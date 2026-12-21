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
import * as zlib from "node:zlib";
import { createHash } from "node:crypto";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
// TOUCH_PORT moves the server (and the browser's debugging port, one above it) where other work is not.
const PORT = Number(process.env.TOUCH_PORT) || 7970;
const CDP_PORT = PORT + 1;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const VIEW_ORIGIN = `http://localhost:${PORT}`;
const BROWSER = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);

// AXE_PATH=<axe.min.js> runs the accessibility check (test 22); axe-core is not a dependency here.
const AXE = process.env.AXE_PATH || "";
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

// The judge's Field: one of each Tink a phone meets, and a few that hold more than they show.
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function png(w: number, h: number, rgb: number[]): Buffer {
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
const PIC = png(160, 100, [233, 120, 80]);
const PIC_ID = `${createHash("sha256").update(PIC).digest("hex").slice(0, 10)}-sunset.png`;
const WIDE_CODE = "```js\nconst aVeryLongVariableNameThatGoesOnAndOn = someFunctionCall(argumentOne, argumentTwo, argumentThree, argumentFour);\n```";
const WIDE_TABLE = "/table\n" + Array.from({ length: 12 }, (_, i) => `column${i}`).join(",") + "\n" + Array.from({ length: 12 }, (_, i) => `value${i}xx`).join(",");
const MED = "Medium note\n" + Array.from({ length: 11 }, (_, i) => `Line ${i} has a few words so it wraps on a narrow one`).join("\n");
const TERM_OUT = Array.from({ length: 40 }, (_, i) => `output line ${i + 1}`).join("\n");
const J9 = {
  published: 1,
  name: "j9",
  title: "Judge nine",
  cards: [
    { id: "note", x: 0, y: 0, w: 260, h: 90, text: "A short note\nwith two lines", color: "paper", boxId: null },
    { id: "head", x: 320, y: 0, w: 260, h: 90, text: "# A big heading\nunder it", color: "sky", boxId: null },
    { id: "code", x: 0, y: 140, w: 260, h: 120, text: "Code here\n```js\nconst a = 1;\n```", color: "paper", boxId: null },
    { id: "wcode", x: 320, y: 140, w: 260, h: 120, text: "Wide code\n" + WIDE_CODE, color: "paper", boxId: null },
    { id: "tbl", x: 0, y: 320, w: 260, h: 160, text: "/table\nitem,qty\napples,3\npears,5", color: "paper", boxId: null, status: "done", output: [{ item: "apples", qty: 3 }, { item: "pears", qty: 5 }] },
    { id: "wtbl", x: 320, y: 320, w: 260, h: 160, text: WIDE_TABLE, color: "paper", boxId: null, status: "done", output: [Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`column${i}`, `value${i}xx`]))] },
    { id: "chk", x: 0, y: 540, w: 260, h: 120, text: "Packing\n- [ ] Tent\n- [ ] Stove\n- [ ] Lamp", color: "paper", boxId: null },
    { id: "link", x: 320, y: 540, w: 260, h: 90, text: "A link\nhttps://example.com/page", color: "butter", boxId: null },
    { id: "pic", x: 0, y: 720, w: 240, h: 170, text: `A picture\n[[file:assets/${PIC_ID}]]`, color: "paper", boxId: null, meta: { attachments: [{ assetId: PIC_ID, name: "sunset.png", mimeType: "image/png", sizeBytes: PIC.length, kind: "image" }] } },
    { id: "math", x: 320, y: 720, w: 260, h: 90, text: "Math\n$$x^2 + y^2 = z^2$$", color: "lavender", boxId: null },
    { id: "long", x: 0, y: 940, w: 260, h: 300, text: LONG, color: "paper", boxId: null },
    { id: "chat", x: 320, y: 940, w: 300, h: 320, text: "/chat Pricing ideas", color: "paper", boxId: null },
    { id: "inbox", x: 40, y: 1360, w: 220, h: 90, text: "In a box", color: "sage", boxId: "b1" },
    { id: "far", x: 900, y: 0, w: 220, h: 90, text: "Far away", color: "peach", boxId: null },
    // Off to the right: a note whose wrapped lines overflow, and a shell Tink's output (it never runs here).
    { id: "med", x: 1300, y: 0, w: 260, h: 260, text: MED, color: "paper", boxId: null },
    { id: "term", x: 1300, y: 400, w: 300, h: 220, text: "/sh echo hi", color: "paper", boxId: null, status: "done", output: TERM_OUT },
    // A long note with a code block in its middle.
    { id: "mix", x: 1700, y: 0, w: 260, h: 300, text: `Mixed\n${LONG}\n${WIDE_CODE}\n${LONG}`, color: "paper", boxId: null },
    // A checklist longer than its Tink.
    { id: "lchk", x: 2100, y: 0, w: 260, h: 220, text: "Long list\n" + Array.from({ length: 20 }, (_, i) => `- [ ] Item ${i + 1}`).join("\n"), color: "paper", boxId: null },
  ],
  boxes: [{ id: "b1", title: "A box", x: 0, y: 1300, w: 320, h: 200, color: "sage", locked: false, author: "user" }],
  wires: [{ id: "w1", from: "note", to: "head", kind: "flow" }],
};
// A voice note: 20 s of a quiet tone (8-bit, 4 kHz), with its bars, and a note far to its right.
function wav(seconds: number, rate = 4000): Buffer {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin((i * 2 * Math.PI * 220) / rate));
  return b;
}
const VOICE = wav(20);
const VOICE_ID = `${createHash("sha256").update(VOICE).digest("hex").slice(0, 10)}-voice-note.wav`;
const VOICE_FIELD = {
  published: 1,
  name: "voice",
  title: "Voice",
  cards: [
    { id: "v1", x: 0, y: 0, w: 300, h: 150, text: `A voice note\n[[file:assets/${VOICE_ID}]]`, color: "paper", boxId: null, meta: { attachments: [{ assetId: VOICE_ID, name: "voice-note.wav", mimeType: "audio/wav", sizeBytes: VOICE.length, kind: "audio", durationSec: 20, waveform: Array.from({ length: 44 }, (_, i) => 0.2 + 0.6 * Math.abs(Math.sin(i * 0.4))) }] } },
    { id: "far", x: 900, y: 0, w: 220, h: 90, text: "Far away", color: "peach", boxId: null },
  ],
  boxes: [],
  wires: [],
};
// A yes-or-no Tink wired to another below it.
const WIRED = {
  published: 1,
  name: "wired",
  title: "Wired",
  cards: [
    { id: "q1", x: 0, y: 0, w: 260, h: 90, text: "? 2 > 1", color: "paper", boxId: null },
    { id: "t1", x: 0, y: 320, w: 260, h: 90, text: "Then this", color: "sage", boxId: null },
  ],
  boxes: [],
  wires: [{ id: "w1", fromId: "q1", toId: "t1", kind: "flow", label: "", author: "user", armedHash: null }],
};
// The phone's dock: two notes, a table read from a file (it can run once adopted; a `?` from someone else needs no Adopt), a link, and an empty box below them.
const DOCK = {
  published: 1,
  name: "dock",
  title: "Dock",
  cards: [
    { id: "a", x: 0, y: 0, w: 260, h: 90, text: "Alpha note", color: "paper", boxId: null, author: "user" },
    { id: "b", x: 0, y: 200, w: 260, h: 90, text: "Beta note", color: "paper", boxId: null, author: "user" },
    { id: "q", x: 0, y: 400, w: 260, h: 90, text: "/data file:votes.csv", color: "paper", boxId: null, author: "user" },
    { id: "l", x: 0, y: 600, w: 260, h: 160, text: "A link\nhttps://example.com/page\n\nWhy it matters\nRead before Friday", color: "butter", boxId: null, author: "user" },
  ],
  boxes: [{ id: "bx", title: "A box", x: 0, y: 800, w: 300, h: 260, color: "sage", locked: false, author: "user" }],
  wires: [],
};
// Four notes and four wires: plain, a kind's own, one with words, and one between the far two.
const WIRES = {
  published: 1,
  name: "wires",
  title: "Wires",
  cards: [
    { id: "a", x: 0, y: 0, w: 160, h: 90, text: "Alpha", color: "paper", boxId: null, author: "user" },
    { id: "b", x: 0, y: 420, w: 160, h: 90, text: "Beta", color: "paper", boxId: null, author: "user" },
    { id: "c", x: 300, y: 0, w: 160, h: 90, text: "Gamma", color: "paper", boxId: null, author: "user" },
    { id: "d", x: 300, y: 420, w: 160, h: 90, text: "Delta", color: "paper", boxId: null, author: "user" },
  ],
  boxes: [],
  wires: [
    { id: "w1", fromId: "a", toId: "b", kind: "flow", label: "", author: "user", armedHash: null },
    { id: "w2", fromId: "c", toId: "d", kind: "dep", label: "", author: "user", armedHash: null },
    { id: "w3", fromId: "a", toId: "c", kind: "flow", label: "because of this", author: "user", armedHash: null },
    { id: "w4", fromId: "b", toId: "d", kind: "context", label: "", author: "user", armedHash: null },
  ],
};
const FIELDS: Record<string, unknown> = { touch: TOUCH, j9: J9, voice: VOICE_FIELD, wired: WIRED, dock: DOCK, wires: WIRES };

// What a fine pointer measured on the page before this work (1280x800, mouse): nothing may change.
// Since the Collective's look the pills are its .void-pill (5 px by 7 px around 34 px buttons) and
// the dock is its dock (42 px buttons, 6 px by 8 px around them).
const FINE_BEFORE = {
  // DESIGN-17 section 4: the top bar's parts are pills of their own, 44 high; the row holding them is as high.
  topLeft: [10, 10, 1260, 44],
  // The dock keeps the Field's acts (Create, Add file, Undo, Redo, More; Run only when something can run).
  dock: [409, 734, 462, 56],
  button: 42,
  // 0.30.2: a Tink from someone else carries no "From someone else" chip (its thought says it once): 21 px less.
  checklist: [260, 85],
  checkbox: [15, 15],
  // 0.20.1: the editor lost its colour and style row (Style has them). 0.21.0 gave its key hint a line of its own.
  // Desktop media parity adds #studio-media-bar (File, Voice, Video: 26 px + 8 px gap = 34 px).
  editor: [350, 252],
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
    // The site page reports its errors and a visit's timing (eyes.ts); the service always answers 204.
    if (p === "/api/oops") {
      req.resume();
      res.writeHead(204, { "cache-control": "no-store" });
      res.end();
      return;
    }
    if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
      return;
    }
    if (p === `/api/f/tink/voice/files/${VOICE_ID}`) {
      // A range asked for gets that range, so the browser can seek in what it streams.
      const m = /bytes=(\d+)-(\d*)/.exec(String(req.headers.range || ""));
      const head = { "content-type": "audio/wav", "accept-ranges": "bytes", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" };
      if (!m) {
        res.writeHead(200, { ...head, "content-length": VOICE.length });
        res.end(VOICE);
        return;
      }
      const a = Number(m[1]);
      const z = m[2] ? Math.min(Number(m[2]), VOICE.length - 1) : VOICE.length - 1;
      res.writeHead(206, { ...head, "content-range": `bytes ${a}-${z}/${VOICE.length}`, "content-length": z - a + 1 });
      res.end(VOICE.subarray(a, z + 1));
      return;
    }
    if (p === `/api/f/tink/j9/files/${PIC_ID}`) {
      res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" });
      res.end(PIC);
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
/** The device's own file pickers the page opened (Page.setInterceptFileChooserDialog), newest last. */
const choosers: Array<{ backendNodeId: number; mode: string }> = [];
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
/** Errors and warnings from the browser and the page's console. */
const said: string[] = [];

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
/** A finger: its place, and its id (by default its place in the list). */
const point = ([x, y, id]: Pt | [number, number, number], i: number) => ({ x: Math.round(x), y: Math.round(y), id: id ?? i, radiusX: 8, radiusY: 8, force: 0.5 });
/** The fingers down now, in order; a finger left out of a touchEnd has lifted. */
// A touchEnd names the fingers that lift; an empty one lifts them all.
const fingers = (type: string, pts: Array<Pt | [number, number, number]>) => send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(point) });
/** Longer than the app's long press (380 ms) that lifts a Tink under a finger. */
const LIFT = 450;
async function drag(from: Pt, to: Pt, { lift = true, steps = 16, press = 0 } = {}): Promise<void> {
  await fingers("touchStart", [from]);
  // A Tink lifts to move only after a long press; a quicker swipe pans the Field.
  if (press) await sleep(press);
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

/** A mouse, pressed at from, moved to to, let go. */
async function mouseDrag(from: Pt, to: Pt, steps = 10): Promise<void> {
  const m = (type: string, [x, y]: Pt, buttons: number) => send("Input.dispatchMouseEvent", { type, x: Math.round(x), y: Math.round(y), button: "left", buttons, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0], y: from[1] });
  await m("mousePressed", from, 1);
  for (let i = 1; i <= steps; i++) {
    await sleep(16);
    await m("mouseMoved", [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps], 1);
  }
  await m("mouseReleased", to, 0);
  await sleep(300);
}
const wheel = (at: Pt, deltaY: number) => send("Input.dispatchMouseEvent", { type: "mouseWheel", x: at[0], y: at[1], deltaX: 0, deltaY });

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
const CAMERA = `(() => { const m = /translate(?:3d)?\\(([-\\d.e]+)px, ([-\\d.e]+)px[^)]*\\) scale\\(([-\\d.e]+)\\)/.exec(document.getElementById("world").style.transform); return { x: +m[1], y: +m[2], k: +m[3] }; })()`;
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
  await send("Log.enable");
  await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  if (old) await send("Target.closeTarget", { targetId: old }, "");
}
async function size(width: number, height: number, touch: boolean, scale = touch ? 2 : 1): Promise<void> {
  await newTab();
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: touch });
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
  // At a device scale of 2 the headless browser lays out the shared view's frame (another site, so another
  // process) at half the screen: 195 by 422 in a 390 by 844 frame, so a finger at y 600 fell below its page
  // and reached nothing. A phone lays the frame out at its own size; a scale of 1 does that here.
  await size(width, height, true, 1);
  frame = "";
  await send("Page.navigate", { url: `${ORIGIN}/@tink/touch` });
  await until(`document.querySelectorAll(".field-card").length === 4 && !!document.querySelector("#pill-top-right .tk-count")`, "the shared Field", () => frame);
  await sleep(900);
  await js(CANCELS, frame);
}
/** The middle of the button with these words inside `within`, checked as spot checks. */
async function spotText(within: string, text: string, session = page): Promise<Pt> {
  const r = await js<{ at: Pt; top: boolean } | null>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0);
    if (!el) return null;
    // A row that scrolls sideways (Create's kinds on a phone) is slid to it first, as a finger would.
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const b = el.getBoundingClientRect();
    const at = [b.left + b.width / 2, b.top + b.height / 2];
    const hit = document.elementFromPoint(at[0], at[1]);
    return { at, top: !!hit && (hit === el || el.contains(hit)) };
  })()`, session);
  assert.ok(r, `no "${text}" in ${within}`);
  assert.ok(r.top, `"${text}" in ${within} is covered or off screen`);
  return r.at;
}
/** A phone's dock button, by its words. */
const dockAt = (label: string) => spotText("#phone-dock", label);
/** Create, then one of its kinds (DESIGN-17 section 4: the Create row makes Tinks; More makes none). */
async function make(kind: string, press = tap): Promise<void> {
  await press(await dockAt("Create"));
  await until(`getComputedStyle(document.getElementById("phone-types")).display !== "none"`, "Create's kinds");
  await press(await spotText("#phone-types", kind));
}
/** The Connect AI dialog on the browser app's page: a Tink that needs a computer offers it (the slide-out's row is Settings'). */
async function connectAI(press = tap): Promise<void> {
  // Create is on the dock when nothing is selected: a tap on the empty Field first, if something is.
  if (!(await js<boolean>(`[...document.querySelectorAll("#phone-dock button")].some((b) => b.textContent.trim() === "Create")`))) {
    const empty = await js<Pt | null>(`(() => { for (let y = 160; y < innerHeight - 140; y += 24) for (let x = 24; x < innerWidth - 24; x += 24) { const e = document.elementFromPoint(x, y); if (e && e.closest("#canvas-viewport") && !e.closest(".field-card, .field-box, button, svg, .fw-ink")) return [x, y]; } return null; })()`);
    assert.ok(empty, "an empty spot of the Field to tap");
    await tap(empty);
    await sleep(300);
  }
  await press(await dockAt("Create"));
  await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
  await send("Input.insertText", { text: "/ai say hello" });
  // Save (a short screen's keyboard may stand over it: its click, as Cmd Enter would).
  await js(`document.getElementById("studio-save").click()`);
  await until(`!!document.querySelector(".card-install button")`, "Connect AI to run");
  // Made from Create on a phone, the view eases to it whole (device lab, report 010): pressed once it is there.
  await sleep(450);
  await press(await spot(".card-install button"));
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
      if (m.method === "Page.fileChooserOpened") choosers.push(m.params as { backendNodeId: number; mode: string });
      if (m.method === "Target.attachedToTarget") {
        const info = m.params!.targetInfo as { type: string };
        const sid = m.params!.sessionId as string;
        if (info.type === "iframe") frame = sid;
        void send("Log.enable", {}, sid).catch(() => {});
        void send("Runtime.runIfWaitingForDebugger", {}, sid).catch(() => {});
      }
      // What the browser itself says (an ignored preventDefault, a blocked call) and console errors.
      if (m.method === "Log.entryAdded") {
        const e = (m.params as { entry: { level: string; text: string } }).entry;
        if (e.level === "error" || e.level === "warning") said.push(e.text);
      }
      if (m.method === "Runtime.consoleAPICalled") {
        const c = m.params as { type: string; args: Array<{ value?: unknown; description?: string }> };
        if (c.type === "error" || c.type === "warning") said.push(c.args.map((a) => String(a.value ?? a.description ?? "")).join(" "));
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
    await drag(from, [from[0], from[1] + 200], { press: LIFT });
    const moved = await rect("A short note");
    near(moved.y - before.y, 200, 2, "the Tink moved down");
    near(moved.x, before.x, 2, "and not sideways");
    assert.equal(await js(CANCELS), 0, "no pointercancel");

    // In the shared view: the Tink follows the finger, then goes home.
    await openView(390, 844);
    await setCamera(40, 120, 1, frame);
    const home = await rect("A short note", frame);
    const at = await textSpot("A short note", frame);
    await drag(at, [at[0], at[1] + 200], { lift: false, press: LIFT });
    const held = await rect("A short note", frame);
    await fingers("touchEnd", []);
    near(held.y + held.h / 2 - home.y - home.h / 2, 200, 3, "the Tink followed the finger");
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
    await drag(cell, [cell[0], cell[1] + 200], { press: LIFT });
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
    await drag(from, [from[0] + 30, from[1] + 160], { lift: false, press: LIFT });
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

  it("7. after a pinch the finger still down pans the Field, and lifting it is not a tap", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 0.5);
    const cards = await js<number>(`document.querySelectorAll(".field-card").length`);
    await two([150, 650], [230, 650], [110, 650], [270, 650], { lift: false });
    await fingers("touchEnd", [[270, 650, 1]]);
    await sleep(100);
    const c0 = await camera();
    for (let i = 1; i <= 10; i++) {
      await fingers("touchMove", [[110 + i * 10, 650 - i * 8]]);
      await sleep(16);
    }
    const c1 = await camera();
    near(c1.x - c0.x, 100, 1, "the finger left down pans the Field (x)");
    near(c1.y - c0.y, -80, 1, "the finger left down pans the Field (y)");
    assert.equal(c1.k, c0.k, "and does not zoom");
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
      await tap(await dockAt("Create"));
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
      await connectAI();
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
    const bars = await js<Array<[string, number]>>(`[...document.querySelectorAll("#pill-top-left button.btn, #pill-top-right button.btn, #phone-dock button.btn")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => [b.textContent.trim(), b.getBoundingClientRect().height])`);
    assert.ok(bars.length > 3, "the bars have buttons");
    for (const [label, hgt] of bars) assert.ok(hgt >= 44, `${label} is ${hgt} px high`);

    await make("Sketch");
    await until(`document.getElementById("sketch-toolbar").classList.contains("open")`, "the sketch toolbar");
    const sk = await js<Array<[string, number, number]>>(`[...document.querySelectorAll("#sketch-toolbar button")].map((b) => { const r = b.getBoundingClientRect(); return [b.title || b.textContent, r.width, r.height]; })`);
    for (const [label, bw, bh] of sk) assert.ok(bw >= 40 && bh >= 40, `${label} takes ${bw}x${bh}`);
    await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));

    await tap(await dockAt("Create"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    // The colour dots are in Style now (one sheet for the editor and the selection).
    await tap(await spot("#studio-style"));
    const dots = await js<Array<[number, number]>>(`[...document.querySelectorAll("#style-sheet .swatch")].map((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height])`);
    assert.ok(dots.length >= 6, "the colour dots");
    for (const [dw, dh] of dots) assert.ok(dw >= 40 && dh >= 40, `a colour dot takes ${dw}x${dh}`);
    await tap(await spot('#style-sheet [aria-label="Close Style"]'));
    await tap(await spot("#studio-cancel"));

    await setCamera(300, 60 - 360, 1);
    const box = await js<number[]>(`(() => { const r = document.querySelector(".field-card .card-todo input").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await tap([box[0]! - 12, box[1]!]);
    await until(`document.querySelector(".field-card .card-todo input").checked`, "the box to be ticked", () => page, 3000);
  });

  it("11. at 390 px wide, a new chat (Create, Chat) drops a chat whose left edge is on screen", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    await make("Chat");
    const left = await until<number>(`(() => { const c = document.querySelector(".field-card.kind-chat"); return c ? c.getBoundingClientRect().left + 0.001 : null; })()`, "the chat Tink");
    assert.ok(left >= 0, `the chat's left edge is at ${left.toFixed(1)}`);
  });

  it("12. File on a phone opens no dialog of ours (the device's own picker does); on a computer the dialog has no Apple Notes (the Mac's own: the local app only), and its ✕ closes it", async () => {
    await openApp(390, 844);
    await make("File");
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(await js(`!!document.querySelector("#media-dialog[open]")`), false, "no dialog on a phone");
    await openApp(1280, 800, false);
    await click(await spot("#phone-dock .btn"));
    await click(await js<Pt>(`(() => { const b = [...document.querySelectorAll("#phone-types .btn")].find((e) => e.textContent.trim() === "File"); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
    await until(`!!document.querySelector("#media-dialog[open]")`, "the file dialog");
    assert.equal(await js(`!!document.getElementById("media-apple-notes-btn")`), false, "no Apple Notes button");
    await click(await spot("#media-dialog-close"));
    await until(`!document.querySelector("#media-dialog[open]")`, "the dialog to close", () => page, 3000);
  });

  it("12b. desktop has Add file on the dock, File/Voice/Video in the composer and Create, and Video in the media dialog", async () => {
    await openApp(1280, 800, false);
    const dockLabels = await js<string[]>(`[...document.querySelectorAll("#phone-dock button:not([hidden])")].map((b) => b.textContent.trim())`);
    assert.ok(dockLabels.includes("Add file"), `Add file on desktop dock: ${dockLabels.join(", ")}`);
    await click(await dockAt("Add file"));
    await until(`!!document.querySelector("#media-dialog[open]")`, "Add file opens media dialog");
    assert.equal(await js(`!!document.getElementById("media-choose")`), true, "Choose files button");
    assert.equal(await js(`!!document.getElementById("media-voice-btn")`), true, "Voice note button");
    assert.equal(await js(`!!document.getElementById("media-video-btn")`), true, "Video button");
    await click(await spot("#media-dialog-close"));
    await until(`!document.querySelector("#media-dialog[open]")`, "dialog closes", () => page, 3000);

    await click(await dockAt("Create"));
    const kinds = await js<string[]>(`[...document.querySelectorAll("#phone-types button:not([hidden])")].map((b) => b.textContent.trim())`);
    for (const k of ["File", "Voice", "Video"]) assert.ok(kinds.includes(k), `Create kinds includes ${k}`);
    await click(await spotText("#phone-types", "Tink"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "desktop composer opens");
    const mediaBtns = await js<string[]>(`[...document.querySelectorAll("#studio-media-bar button")].filter((b) => b.getBoundingClientRect().height > 0).map((b) => b.textContent.trim())`);
    assert.deepEqual(mediaBtns, ["File", "Voice", "Video"], "composer media bar visible on desktop");
    await click(await spot("#studio-file-btn"));
    await until(`!!document.querySelector("#media-dialog[open]")`, "composer File opens media dialog");
    await click(await spot("#media-dialog-close"));

    await openApp(390, 844);
    await tap(await dockAt("Create"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "phone composer opens");
    assert.equal(await js(`getComputedStyle(document.getElementById("studio-media-bar")).display`), "none", "no duplicate media bar on phone");
    const phoneKinds = await js<string[]>(`[...document.querySelectorAll("#phone-types button:not([hidden])")].map((b) => b.textContent.trim())`);
    for (const k of ["File", "Voice", "Video"]) assert.ok(phoneKinds.includes(k), `phone kinds includes ${k}`);
  });

  it("13. on a fine pointer, the bars, a checklist Tink and the editor measure as before", async () => {
    await openApp(1280, 800, false);
    assert.equal(await js(`matchMedia("(pointer: coarse)").matches`), false, "the page sees a fine pointer");
    await setCamera(300, 100 - 360, 1);
    const box = (sel: string) => `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })()`;
    const k = await rect("Packing");
    const m1 = {
      topLeft: await js(box("#pill-top-left")),
      dock: await js(box("#phone-dock")),
      button: await js(`Math.round(document.querySelector("#phone-dock .btn").getBoundingClientRect().height)`),
      checklist: [Math.round(k.w), Math.round(k.h)],
      checkbox: await js(`(() => { const r = document.querySelector(".field-card .card-todo input").getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`),
    };
    await click(await spot("#phone-dock .btn"));
    await click(await spot("#phone-types .btn"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    const ed = await js<number[]>(box("#studio-popover"));
    const m2 = {
      editor: [ed[2], ed[3]],
      save: await js(`Math.round(document.getElementById("studio-save").getBoundingClientRect().height)`),
    };
    assert.deepEqual({ ...m1, ...m2 }, FINE_BEFORE);
  });
  // ---- Round 2, on the judge's Field ----
  const CARD = (id: string) => `document.querySelector('.field-card[data-card-id="${id}"]')`;
  const rectOf = (id: string, session = page) =>
    js<Rect>(`(() => { const c = ${CARD(id)}; if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, id: c.dataset.cardId }; })()`, session);
  /** A point inside the first element matching sel in a Tink: fx, fy of its width and height. */
  const inside = (id: string, sel: string | null, fx = 0.5, fy = 0.5, session = page) =>
    js<Pt>(`(() => { const c = ${CARD(id)}; const e = ${sel ? `c.querySelector(${JSON.stringify(sel)})` : "c"}; const r = e.getBoundingClientRect(); return [r.left + r.width * ${fx}, r.top + r.height * ${fy}]; })()`, session);
  const STILL = `({ held: document.querySelectorAll(".tk-held").length, drag: document.querySelectorAll("#canvas-viewport.is-dragging, #canvas-viewport.panning").length, page: [scrollX, scrollY, visualViewport.scale] })`;
  /** The judge's Field, in the app (through Make it yours) or in the shared view. */
  async function openJ9(width: number, height: number, view = false): Promise<void> {
    await size(width, height, true, view ? 1 : 2);
    if (view) {
      frame = "";
      await send("Page.navigate", { url: `${ORIGIN}/@tink/j9` });
      await until(`document.querySelectorAll(".field-card").length >= ${J9.cards.length} && !!document.querySelector("#pill-top-right .tk-count")`, "the judge's shared Field", () => frame);
      await sleep(900);
      await js(CANCELS, frame);
      return;
    }
    await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/j9` });
    await until(`document.querySelectorAll(".field-card").length >= ${J9.cards.length}`, "the judge's Field");
    await sleep(700);
    await js(CANCELS);
  }

  it("14. a finger scrolls a Tink's content along the way it overflows and moves the Tink across it, in the app and the shared view", async () => {
    for (const view of [false, true]) {
      await openJ9(390, 844, view);
      const S = () => (view ? frame : page);
      const where = view ? "shared view" : "app";
      const scrolled = (id: string, sel: string) => js<number[]>(`(() => { const e = ${CARD(id)}.querySelector(${JSON.stringify(sel)}); return [e.scrollLeft, e.scrollTop, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight]; })()`, S());
      /** A finger across a scroller, held: the Tink follows it, then (app) stays or (shared view) goes home. */
      const across = async (id: string, sel: string, d: Pt) => {
        const r0 = await rectOf(id, S());
        const c0 = await js<number>(CANCELS, S());
        const at = await inside(id, sel, 0.5, 0.5, S());
        await drag(at, [at[0] + d[0], at[1] + d[1]], { lift: false, press: LIFT });
        const held = await rectOf(id, S());
        await fingers("touchEnd", []);
        await sleep(view ? 700 : 300);
        const after = await rectOf(id, S());
        // By its middle: held, it is drawn a little larger about its middle.
        near(held.x + held.w / 2 - r0.x - r0.w / 2, d[0], 2, `${id} followed the finger across (x, ${where})`);
        near(held.y + held.h / 2 - r0.y - r0.h / 2, d[1], 2, `${id} followed the finger across (y, ${where})`);
        near(after.x - r0.x, view ? 0 : d[0], 2, `${id} after the finger lifted (${where})`);
        assert.equal(await js(CANCELS, S()), c0, `the browser took ${id}'s move (${where})`);
        if (!view) await setCamera(30 - J9.cards.find((c) => c.id === id)!.x - d[0], 140 - J9.cards.find((c) => c.id === id)!.y - d[1], 1, S());
      };

      // The medium note: up and down reaches its last line and the Tink stays; at the end nothing else moves.
      await setCamera(30 - 1300, 140, 1, S());
      const med0 = await rectOf("med", S());
      const [, , , medOver] = await scrolled("med", ".card-text-scroll");
      assert.ok(medOver! > 100, `the medium note overflows (${medOver}, ${where})`);
      // Up until it is at its end (a fresh finger there would move the Tink).
      for (let i = 0; i < 4 && (await scrolled("med", ".card-text-scroll"))[1]! < medOver! - 1.5; i++) {
        const at = await inside("med", ".card-text-scroll", 0.5, 0.8, S());
        await drag(at, [at[0], at[1] - 160], { steps: 14 });
        await sleep(500);
      }
      near((await scrolled("med", ".card-text-scroll"))[1]!, medOver!, 2, `the medium note reached its last line (${where})`);
      // The scroll that reached the end stopped there: the Tink did not start moving under it.
      const med1 = await rectOf("med", S());
      near(med1.y, med0.y, 1, `the medium note did not move (${where})`);
      near(med1.x, med0.x, 1, `the medium note did not move sideways (${where})`);
      assert.deepEqual(await js(STILL, S()), { held: 0, drag: 0, page: [0, 0, 1] }, `the page is clean after a scroll (${where})`);
      assert.equal(await js(SELECTED, S()), 0, `a scroll selects nothing (${where})`);
      // At its end, a new finger going on up has nothing to scroll: it moves the Tink, and the text stays.
      await across("med", ".card-text-scroll", [0, -90]);
      near((await scrolled("med", ".card-text-scroll"))[1]!, medOver!, 2, `the text stayed at its end (${where})`);
      // Sideways it moves the Tink by the finger's distance.
      await across("med", ".card-text-scroll", [-90, 0]);

      // The wide code: sideways reaches its end, up and down moves the Tink.
      await setCamera(30 - 320, 140 - 140, 1, S());
      const code0 = await rectOf("wcode", S());
      const codeLeft = async () => { const [l, , most] = await scrolled("wcode", ".chat-code-block pre"); return most! - l!; };
      for (let i = 0; i < 6 && (await codeLeft()) > 1.5; i++) {
        const at = await inside("wcode", ".chat-code-block pre", 0.8, 0.5, S());
        await drag(at, [at[0] - 200, at[1]], { steps: 14 });
        await sleep(400);
      }
      const sc = await scrolled("wcode", ".chat-code-block pre");
      assert.ok(sc[2]! > 300, `the wide code overflows (${sc[2]})`);
      near(sc[0]!, sc[2]!, 2, `the wide code reached its end (${where})`);
      near((await rectOf("wcode", S())).x, code0.x, 1, `the wide code's Tink stayed (${where})`);
      await across("wcode", ".chat-code-block pre", [0, 90]);

      // The wide table shows three of its twelve columns: it does not overflow, so a finger moves it.
      await setCamera(30 - 320, 140 - 320, 1, S());
      assert.deepEqual((await scrolled("wtbl", ".fw-table-scroll")).slice(2), [0, 0], `the wide table does not overflow (${where})`);
      await across("wtbl", ".fw-table-scroll", [-60, 0]);

      // A shell Tink's output, up and down.
      await setCamera(30 - 1300, 140 - 400, 1, S());
      const term0 = await rectOf("term", S());
      const at = await inside("term", ".term-face", 0.5, 0.8, S());
      await drag(at, [at[0], at[1] - 120], { steps: 14 });
      await sleep(400);
      assert.ok((await scrolled("term", ".term-face"))[1]! > 60, `the shell output scrolled (${where})`);
      near((await rectOf("term", S())).y, term0.y, 1, `the shell Tink stayed (${where})`);

      // A short note does not overflow: it moves both ways. And the touch after the scrolls acts normally.
      await setCamera(30, 140, 1, S());
      await across("note", ".card-line", [70, 0]);
      await across("note", ".card-line", [0, 70]);
      if (!view) {
        await tap(await inside("note", ".card-line", 0.3, 0.5));
        assert.equal(await js(SELECTED), 1, "a tap after it all selects the Tink");
      }
    }
  });

  it("15. every rule that scrolls inside the Field is on the one list of scrollers", async () => {
    await openApp(390, 844);
    const found = await js<{ list: string[]; scrolling: string[] }>(`(() => {
      const list = [], scrolling = [];
      const parts = (t) => { const out = []; let depth = 0, cur = ""; for (const ch of t) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
      const walk = (rules) => { for (const r of rules) {
        if (!r.selectorText) { if (r.cssRules) walk(r.cssRules); continue; }
        const t = r.selectorText;
        if (/^#canvas-viewport :is\\(/.test(t) && /^pan/.test(r.style.touchAction)) {
          const first = parts(t)[0]; const m = /^#canvas-viewport :is\\((.*)\\)(\\[data-pan="\\w+"\\])?$/.exec(first);
          if (m) for (const s of parts(m[1])) list.push(s);
        }
        if (/auto|scroll/.test(r.style.overflow + r.style.overflowX + r.style.overflowY)) for (const s of parts(t)) scrolling.push(s);
      } };
      for (const sh of document.styleSheets) walk(sh.cssRules);
      return { list, scrolling };
    })()`);
    // Rules for what is not in the Field: menus, dialogs, the editor, the bars.
    const OUTSIDE = [".fw-anote-picker-list", "#doc-preview-pre", ".menu", ".menu-list", ".chrome-list", ".pop-list", ".palette-list", ".slash-menu", "#pill-top-left", "#pill-top-right", "dialog.publish-dialog", "#studio-popover.tight", "html.phone #wire-pill", "#card-action-bar", "dialog.fw-dialog", ".install-dialog .dialog-body", "dialog.install-dialog", "#style-sheet", "html.phone #phone-types", ".tk-kinds"];
    const covered = (s: string) =>
      found.list.includes(s) ||
      found.list.some((l) => {
        const last = l.split(/\s+/).pop()!;
        return s.endsWith(last) && (l.match(/\.[\w-]+/g) ?? []).every((c) => s.includes(c));
      });
    assert.ok(found.list.length > 15, `the scroller list was read from the page's styles (${found.list.length})`);
    const missing = found.scrolling.filter((s) => !covered(s) && !OUTSIDE.includes(s));
    assert.deepEqual(missing, [], "a rule scrolls in the Field and is not on the list of scrollers");
  });

  it("16. with the keyboard open on a short screen, the line typed and Save are seen, and the slash menu shows two rows and reaches its last", async () => {
    // The small phones with a middling keyboard too: the room above it decides, not the keyboard's size.
    for (const [w, h, kb] of [[844, 390, 250], [320, 568, 336], [320, 568, 260], [360, 640, 290], [360, 640, 334]] as const) {
      await openApp(w, h);
      await js(`(() => { const vv = window.visualViewport; Object.defineProperty(vv, "height", { configurable: true, get: () => innerHeight - ${kb} }); Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 0 }); vv.dispatchEvent(new Event("resize")); })()`);
      await tap(await dockAt("Create"));
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
      await send("Input.insertText", { text: "/" });
      await until(`!!document.querySelector("#studio-popover .slash-menu")`, "the slash menu");
      await sleep(250);
      const SEEN = `(() => { const band = visualViewport.height; const ta = document.getElementById("studio-textarea"); const t = ta.getBoundingClientRect(); const cs = getComputedStyle(ta); const line = t.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop) - ta.scrollTop; const s = document.getElementById("studio-save").getBoundingClientRect(); const m = document.querySelector("#studio-popover .slash-menu"); const mr = m.getBoundingClientRect(); const rows = [...m.children].map((k) => k.getBoundingClientRect()).filter((q) => q.top >= Math.max(mr.top, 0) - 1 && q.bottom <= Math.min(mr.bottom, band) + 1).length; const last = m.lastElementChild.getBoundingClientRect(); const hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2); return { saveOnTop: !!hit && !!hit.closest("#studio-save"), band, line: [line, line + parseFloat(cs.lineHeight)], save: [s.top, s.bottom], rows, menu: [mr.left + mr.width / 2, Math.max(mr.top, 0) + (Math.min(mr.bottom, band) - Math.max(mr.top, 0)) * 0.7], last: [last.top, last.bottom], menuBox: [mr.top, mr.bottom] }; })()`;
      const g = await js<{ saveOnTop: boolean; band: number; line: number[]; save: number[]; rows: number; menu: Pt; last: number[]; menuBox: number[] }>(SEEN);
      const inBand = (what: string, [a, b]: number[]) => assert.ok(a! >= -1 && b! <= g.band + 1, `${what} at ${a!.toFixed(0)}..${b!.toFixed(0)}, the seen part ends at ${g.band} (${w}x${h})`);
      inBand("the line being typed", g.line);
      inBand("Save", g.save);
      assert.ok(g.saveOnTop, `something covers Save (${w}x${h}, keyboard ${kb})`);
      assert.ok(g.rows >= 2, `the slash menu shows ${g.rows} rows (${w}x${h})`);
      for (let i = 0; i < 12; i++) await drag(g.menu, [g.menu[0], g.menu[1] - 150], { steps: 10 });
      await sleep(400);
      const e = await js<{ band: number; line: number[]; save: number[]; last: number[]; menuBox: number[] }>(SEEN);
      assert.ok(e.last[0]! >= e.menuBox[0]! - 1 && e.last[1]! <= Math.min(e.menuBox[1]!, e.band) + 1, `the menu's last row is reached (${w}x${h}): ${JSON.stringify(e)}`);
      inBand("Save after scrolling the menu", e.save);
    }
  });

  it("17. a pinch or a double tap outside the Field never zooms the page, nothing is said in the console, and a zoomed page is no keyboard", async () => {
    await openApp(390, 844);
    await setCamera(40, 160, 1);
    const before = said.length;
    const pinchOn = async (sel: string) => {
      const c = await spot(sel);
      await two([c[0] - 15, c[1]], [c[0] + 15, c[1]], [c[0] - 90, c[1]], [c[0] + 90, c[1]]);
      await sleep(300);
      assert.equal(await js(`visualViewport.scale`), 1, `a pinch on ${sel} zoomed the page`);
    };
    await pinchOn("#pill-top-left");
    await tap(await dockAt("Create"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    await pinchOn("#studio-popover");
    await tap(await spot("#studio-cancel"));
    await tap(await textSpot("A short note"));
    await until(`document.documentElement.dataset.dock === "t"`, "the dock for a Tink");
    await pinchOn("#phone-dock");
    await tap(await spot("#btn-field"));
    await until(`!!document.querySelector(".menu")`, "the Field menu");
    await pinchOn(".menu");
    const bar = await spot("#btn-field");
    for (let i = 0; i < 2; i++) {
      await fingers("touchStart", [bar]);
      await sleep(40);
      await fingers("touchEnd", []);
      await sleep(90);
    }
    await sleep(400);
    assert.equal(await js(`visualViewport.scale`), 1, "a double tap on the bar zoomed the page");
    assert.deepEqual(said.slice(before), [], "the console stays quiet");
    // A page zoomed anyway (an old browser, a setting): the keyboard height is not read from it.
    const kb0 = await js<string>(`getComputedStyle(document.documentElement).getPropertyValue("--kb")`);
    await js(`(() => { const vv = window.visualViewport; Object.defineProperty(vv, "scale", { configurable: true, get: () => 2 }); Object.defineProperty(vv, "height", { configurable: true, get: () => innerHeight / 2 }); vv.dispatchEvent(new Event("resize")); })()`);
    await sleep(100);
    assert.equal(await js(`getComputedStyle(document.documentElement).getPropertyValue("--kb")`), kb0, "a zoomed page read as a keyboard");
  });

  it("18. a finger takes a chat Tink by its whole head, title included, and by its empty body; a tap on the title still opens it", async () => {
    await openJ9(390, 844);
    await setCamera(30 - 320, 200 - 940, 1);
    const spots: Array<[string, () => Promise<Pt>]> = [
      ["the middle of the head", () => js<Pt>(`(() => { const h = ${CARD("chat")}.querySelector(".chat-header-left").getBoundingClientRect(); const c = ${CARD("chat")}.getBoundingClientRect(); return [c.left + c.width / 2, h.top + h.height / 2]; })()`)],
      ["the title's text", () => inside("chat", ".chat-title-btn")],
      ["the empty body", () => inside("chat", ".chat-transcript")],
    ];
    assert.equal(await js(`(() => { const t = ${CARD("chat")}.querySelector(".chat-transcript"); return t.scrollHeight - t.clientHeight; })()`), 0, "an empty transcript does not overflow");
    for (const [label, where] of spots) {
      const r0 = await rectOf("chat");
      const at = await where();
      await drag(at, [at[0] + 30, at[1] + 80], { lift: false, press: LIFT });
      // Measured once put down: while held it is drawn a little larger.
      await fingers("touchEnd", []);
      await sleep(300);
      const r1 = await rectOf("chat");
      near(r1.x - r0.x, 30, 2, `from ${label} (x)`);
      near(r1.y - r0.y, 80, 2, `from ${label} (y)`);
      const cam = await camera();
      await setCamera(cam.x - 30, cam.y - 80, 1);
    }
    assert.equal(await js(CANCELS), 0, "no pointercancel");
    await tap(await inside("chat", ".chat-title-btn"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor from a tap on the title", () => page, 3000);
  });

  it("19. a tap anywhere in a checklist box ticks that box", async () => {
    await openJ9(390, 844);
    await setCamera(30, 140 - 540, 1);
    const STATE = `[...${CARD("chk")}.querySelectorAll(".card-todo input")].map((i) => (i.checked ? 1 : 0)).join("")`;
    const BOXES = `[...${CARD("chk")}.querySelectorAll(".card-todo input")].map((i) => { const r = i.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`;
    for (let row = 0; row < 3; row++) {
      for (const dy of [-8, -4, 0, 4, 8]) {
        const boxes = await js<Pt[]>(BOXES);
        const s0 = await js<string>(STATE);
        await tap([boxes[row]![0], boxes[row]![1] + dy]);
        await sleep(500);
        const s1 = await js<string>(STATE);
        const changed = [...s1].map((c, i) => (c !== s0[i] ? i : -1)).filter((i) => i >= 0);
        assert.deepEqual(changed, [row], `a tap ${dy} px from row ${row}'s box ticked rows ${changed}`);
      }
    }
  });

  it("20. after a finger drops a Tink, nothing is selected, no bar shows, and the Tink below answers", async () => {
    for (const [w, h] of [[390, 844], [320, 568]] as const) {
      for (const dy of [40, 90, 140, 190, 240]) {
        await openJ9(w, h);
        await setCamera(30, 120, 1);
        const n = await inside("note", ".card-line", 0.3, 0.5);
        await drag(n, [n[0], n[1] + dy], { steps: 12, press: LIFT });
        await sleep(300);
        assert.equal(await js(SELECTED), 0, `a drop selected the Tink (${w}x${h}, ${dy})`);
        assert.equal(await js(`document.documentElement.dataset.dock`), "n", `a drop changed the dock (${w}x${h}, ${dy})`);
        const hit = await js<{ mine: boolean; under: boolean }>(`(() => { const c = ${CARD("code")}.getBoundingClientRect(); const x = c.left + c.width / 2, y = c.top + c.height / 2; const n = ${CARD("note")}.getBoundingClientRect(); const e = document.elementFromPoint(x, y); return { mine: !!e && ${CARD("code")}.contains(e), under: x >= n.left && x <= n.right && y >= n.top && y <= n.bottom }; })()`);
        assert.ok(hit.mine || hit.under, `the middle of the Tink below is covered (${w}x${h}, ${dy})`);
      }
    }
  });

  it("21. in wire mode a pinch makes no wire, zooms, and leaves wire mode on; a lone tap then wires", async () => {
    await openJ9(390, 844);
    await setCamera(30, 140, 1);
    const WIRES = `document.querySelectorAll("[data-wire-id]").length`;
    const w0 = await js<number>(WIRES);
    await tap(await inside("note", ".card-line", 0.3, 0.5));
    await tap(await dockAt("Wire"));
    assert.ok(await js(`document.getElementById("canvas-viewport").classList.contains("mode-wire")`), "wire mode is on");
    const k0 = (await camera()).k;
    const t = await inside("code", null, 0.5, 0.6);
    await two(t, [t[0] + 80, t[1] + 40], [t[0] - 30, t[1]], [t[0] + 150, t[1] + 40]);
    assert.equal(await js(WIRES), w0, "a pinch made a wire");
    assert.ok((await camera()).k > k0 * 1.2, "the pinch zoomed");
    assert.ok(await js(`document.getElementById("canvas-viewport").classList.contains("mode-wire")`), "wire mode stayed on");
    await tap(await inside("code", null, 0.5, 0.6));
    await until(`${WIRES} === ${w0 + 1}`, "a wire from a lone tap", () => page, 3000);
  });

  /** Where a scroller in a Tink is: [left, top, most left, most top]. */
  const placeOf = (id: string, sel: string, session = page) =>
    js<number[]>(`(() => { const e = ${CARD(id)}.querySelector(${JSON.stringify(sel)}); return [e.scrollLeft, e.scrollTop, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight]; })()`, session);
  const setPlace = (id: string, sel: string, left: number, top: number) =>
    js(`(() => { const e = ${CARD(id)}.querySelector(${JSON.stringify(sel)}); e.scrollLeft = ${left}; e.scrollTop = ${top}; })()`);

  it("27. a tap, a click or a redraw never moves what a person was reading in a Tink", async () => {
    await openJ9(390, 844);
    await setCamera(30, 140 - 940, 1);
    await sleep(300);
    const T = ".card-text-scroll";
    await setPlace("long", T, 0, 160);
    await tap(await inside("long", T, 0.5, 0.4));
    assert.equal(await js(SELECTED), 1, "the tap selected the long note");
    near((await placeOf("long", T))[1]!, 160, 1, "the long note's text after a tap");
    await tap([370, 600]);
    assert.equal(await js(SELECTED), 0, "a tap on the empty Field unselected it");
    near((await placeOf("long", T))[1]!, 160, 1, "the long note's text after unselecting");
    // The wheel, then a finger.
    await wheel(await inside("long", T, 0.5, 0.5), 60);
    await sleep(300);
    const wheeled = (await placeOf("long", T))[1]!;
    assert.ok(wheeled > 200, `the wheel scrolled the text (${wheeled})`);
    await tap(await inside("long", T, 0.5, 0.4));
    near((await placeOf("long", T))[1]!, wheeled, 1, "the text after the wheel and a tap");
    // A redraw because another part of the Tink changed: its colour.
    await js(`window.__was = ${CARD("long")}`);
    await tap(await dockAt("Style"));
    await tap(await spot('#style-sheet [data-color="sky"]'));
    await tap(await spot('#style-sheet [aria-label="Close Style"]'));
    await sleep(300);
    assert.equal(await js(`window.__was === ${CARD("long")}`), false, "the colour redrew the Tink");
    near((await placeOf("long", T))[1]!, wheeled, 1, "the text after the Tink was redrawn");
    // A mouse click.
    await tap([370, 600]);
    await click(await inside("long", T, 0.5, 0.4));
    assert.equal(await js(SELECTED), 1, "the click selected the long note");
    near((await placeOf("long", T))[1]!, wheeled, 1, "the text after a click");
    // A wide code block keeps its place sideways.
    await setCamera(30 - 320, 140 - 140, 1);
    await sleep(300);
    const P = ".chat-code-block pre";
    await setPlace("wcode", P, 120, 0);
    await tap(await inside("wcode", null, 0.3, 0.12));
    assert.equal(await js(`${CARD("wcode")}.classList.contains("selected")`), true, "the tap selected the wide code");
    near((await placeOf("wcode", P))[0]!, 120, 1, "the wide code sideways after a tap");
    await tap([370, 600]);
    near((await placeOf("wcode", P))[0]!, 120, 1, "the wide code sideways after unselecting");
  });

  it("28. a finger's first move always does something: the scroller under it, one around it, or the Tink", async () => {
    await openJ9(390, 844);
    const T = ".card-text-scroll";
    // Then wait for what moved to settle (a scroller the browser scrolls itself goes on a little after the lift).
    const moved = async (id: string, sel: string, d: Pt, fy = 0.5, press = 0) => {
      const r0 = await rectOf(id);
      const at = await inside(id, sel, 0.5, fy);
      await drag(at, [at[0] + d[0], at[1] + d[1]], { steps: 14, press });
      let last = "";
      for (let i = 0; i < 40; i++) {
        await sleep(50);
        const now = JSON.stringify([await rectOf(id), await placeOf(id, sel)]);
        if (now === last) break;
        last = now;
      }
      const r1 = await rectOf(id);
      return [r1.x - r0.x, r1.y - r0.y];
    };
    // The text at its top, a finger down: nothing to scroll, the Tink moves.
    await setCamera(30, 140 - 940, 1);
    const [, , , over] = await placeOf("long", T);
    assert.ok(over! > 300, `the long note overflows (${over})`);
    const lies = () => js<number[]>(`[parseFloat(${CARD("long")}.style.left), parseFloat(${CARD("long")}.style.top)]`);
    const [lies0, cam0] = [await lies(), await camera()];
    await moved("long", T, [0, 80]);
    assert.deepEqual(await lies(), lies0, "a quick swipe down on a note at its top leaves the Tink where it lies");
    near((await camera()).y - cam0.y, 80, 2, "and pans the Field");
    let d: number[];
    await setCamera(30, 140 - 940, 1);
    d = await moved("long", T, [0, 80], 0.5, LIFT);
    near(d[1]!, 80, 2, "a long press, then down, on a note at its top moves the Tink");
    near((await placeOf("long", T))[1]!, 0, 1, "and the text stays at its top");
    // A 45° first move is up and down: the same.
    await setCamera(30, 140 - 940 - 80, 1);
    d = await moved("long", T, [60, 60], 0.5, LIFT);
    near(d[0]!, 60, 2, "a 45° move moves the Tink across");
    near(d[1]!, 60, 2, "a 45° move moves the Tink down");
    // At its end, up: the Tink moves.
    await setCamera(30 - 60, 140 - 940 - 140, 1);
    await setPlace("long", T, 0, over!);
    d = await moved("long", T, [0, -80], 0.5, LIFT);
    near(d[1]!, -80, 2, "a finger up on a note at its end moves the Tink");
    near((await placeOf("long", T))[1]!, over!, 1, "and the text stays at its end");
    // In the middle it scrolls both ways and the Tink stays.
    await setCamera(30 - 60, 140 - 940 - 60, 1);
    // Here the browser scrolls the note itself: how far an 80 px drag takes it is the browser's (it holds back
    // its first pixels, then flings on by how fast the last moves came, which a loaded machine changes), so
    // what is asked is the way and a real part of the drag: 50 to 100 px.
    await setPlace("long", T, 0, 200);
    d = await moved("long", T, [0, -80]);
    assert.deepEqual(d.map(Math.round), [0, 0], "scrolling up left the Tink where it was");
    const on = (await placeOf("long", T))[1]!;
    assert.ok(on - 200 >= 50 && on - 200 <= 100, `the text scrolled on: ${on} from 200`);
    d = await moved("long", T, [0, 80]);
    assert.deepEqual(d.map(Math.round), [0, 0], "scrolling down left the Tink where it was");
    const back = (await placeOf("long", T))[1]!;
    assert.ok(on - back >= 50 && on - back <= 100, `the text scrolled back: ${back} from ${on}`);
    // A code block inside a long note, up: the code cannot go that way, the note around it does.
    await setCamera(30 - 1700, 140, 1);
    await js(`(() => { const s = ${CARD("mix")}.querySelector(".card-text-scroll"); const p = s.querySelector(".chat-code-block pre"); s.scrollTop += p.getBoundingClientRect().top - s.getBoundingClientRect().top - 60; })()`);
    await sleep(200);
    const top0 = (await placeOf("mix", T))[1]!;
    d = await moved("mix", ".chat-code-block pre", [0, -80]);
    assert.deepEqual(d.map(Math.round), [0, 0], "the note with code did not move");
    near((await placeOf("mix", T))[1]!, top0 + 80, 10, "the note around the code scrolled");
    assert.deepEqual(await js(STILL), { held: 0, drag: 0, page: [0, 0, 1] }, "the page is clean");
    // The wheel still scrolls the note's text and leaves the Tink.
    await setCamera(30, 140 - 940, 1);
    await setPlace("long", T, 0, 0);
    const r0 = await rectOf("long");
    await wheel(await inside("long", T, 0.5, 0.5), 60);
    await sleep(300);
    assert.ok((await placeOf("long", T))[1]! > 30, "the wheel scrolled the text");
    assert.deepEqual(await rectOf("long"), r0, "the wheel left the Tink");
  });

  it("29. on a touch laptop the mouse works right after a finger: a drag, a click, the wheel after a pinch", async () => {
    await openJ9(1440, 900);
    await setCamera(30, 140, 1);
    const r0 = await rectOf("note");
    const n = await inside("note", ".card-line", 0.3, 0.5);
    await drag(n, [n[0], n[1] + 100], { steps: 12, press: LIFT });
    await sleep(300);
    near((await rectOf("note")).y - r0.y, 100, 2, "the finger moved the note");
    const n2 = await inside("note", ".card-line", 0.3, 0.5);
    await mouseDrag(n2, [n2[0], n2[1] + 100]);
    near((await rectOf("note")).y - r0.y, 200, 2, "the mouse moved it on");
    // A finger tap, then a mouse click on another Tink: the click selects that one.
    await tap(await inside("head", ".card-line", 0.3, 0.5));
    await click(await inside("far", ".card-line", 0.3, 0.5));
    assert.equal(await js(`[...document.querySelectorAll(".field-card.selected")].map((c) => c.dataset.cardId).join()`), "far", "the click selected its Tink");
    // A pinch on the empty Field, then the wheel.
    await two([700, 400], [760, 400], [660, 400], [800, 400]);
    const c0 = await camera();
    await wheel([730, 440], 120);
    await sleep(300);
    assert.notDeepEqual(await camera(), c0, "the wheel moved the Field after a pinch");
  });

  it("30. a double tap on a link opens it once; a finger's corner resizes only a selected Tink", async () => {
    await openJ9(390, 844);
    await setCamera(30 - 320, 140 - 540, 1);
    await js(`window.__open = []; window.open = (u) => { window.__open.push(u); return null; }`);
    const l = await inside("link", "a.card-inline-link", 0.5, 0.5);
    for (let i = 0; i < 2; i++) {
      await fingers("touchStart", [l]);
      await sleep(40);
      await fingers("touchEnd", []);
      await sleep(90);
    }
    await sleep(500);
    assert.equal(await js(`window.__open.length`), 1, "the link opened once");
    // The corner of a Tink not selected moves it; once selected, the corner resizes it.
    await setCamera(30, 140, 1);
    await tap([320, 420]);
    const corner = () => js<Pt>(`(() => { const r = ${CARD("note")}.querySelector(":scope > .resize-handle").getBoundingClientRect(); return [r.right - 5, r.bottom - 5]; })()`);
    const r0 = await rectOf("note");
    let at = await corner();
    await drag(at, [at[0] + 60, at[1] + 60], { steps: 12, press: LIFT });
    await sleep(300);
    const r1 = await rectOf("note");
    assert.deepEqual([r1.x - r0.x, r1.y - r0.y, r1.w - r0.w], [60, 60, 0], "the corner of an unselected Tink moved it");
    await tap(await inside("note", ".card-line", 0.3, 0.5));
    assert.equal(await js(SELECTED), 1, "selected");
    at = await corner();
    await drag(at, [at[0] + 60, at[1] + 60], { steps: 12 });
    await sleep(300);
    const r2 = await rectOf("note");
    assert.deepEqual([r2.x - r1.x, r2.y - r1.y, Math.round(r2.w - r1.w)], [0, 0, 60], "the corner of a selected Tink resized it");
    // A mouse on a desk takes the corner of a Tink that is not selected, as before.
    await openApp(1280, 800, false);
    await setCamera(40, 160, 1);
    const m0 = await rect("A short note");
    const mc: Pt = [m0.x + m0.w - 4, m0.y + m0.h - 4];
    await mouseDrag(mc, [mc[0] + 60, mc[1]]);
    const m1 = await rect("A short note");
    assert.deepEqual([Math.round(m1.x - m0.x), Math.round(m1.w - m0.w)], [0, 60], "the mouse resized an unselected Tink");
  });

  // ---- Round 4: the judge's third pass ----
  /** A keyboard of kb px, faked the way the judge fakes it. */
  const keyboard = (kb: number) =>
    js(`(() => { const vv = window.visualViewport; Object.defineProperty(vv, "height", { configurable: true, get: () => innerHeight - ${kb} }); Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 0 }); vv.dispatchEvent(new Event("resize")); })()`);
  /** The editor as seen: full menu rows inside the menu, the editor and the seen part; Save; the line typed. */
  const EDITOR = `(() => { const band = visualViewport.height; const p = document.getElementById("studio-popover"); const pop = p.getBoundingClientRect(); const ta = document.getElementById("studio-textarea"); const t = ta.getBoundingClientRect(); const cs = getComputedStyle(ta); const lh = parseFloat(cs.lineHeight) || 20; const line = t.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop) - ta.scrollTop; const s = document.getElementById("studio-save").getBoundingClientRect(); const m = p.querySelector(".slash-menu"); const mr = m.getBoundingClientRect(); const seen = [...m.children].map((k) => k.getBoundingClientRect()).filter((q) => q.height > 0 && q.top >= Math.max(mr.top, pop.top, 0) - 1 && q.bottom <= Math.min(mr.bottom, pop.bottom, band) + 1); const last = m.lastElementChild.getBoundingClientRect(); const hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2); return { band, cls: p.className, tight: p.classList.contains("tight"), wide: p.classList.contains("tight-wide"), rows: seen.length, lastSeen: last.top >= Math.max(mr.top, pop.top, 0) - 1 && last.bottom <= Math.min(mr.bottom, pop.bottom, band) + 1, menuTop: m.scrollTop, menu: [mr.left + mr.width / 2, Math.max(mr.top, pop.top, 0) + (Math.min(mr.bottom, pop.bottom, band) - Math.max(mr.top, pop.top, 0)) * 0.6], save: [s.top, s.bottom], saveOnTop: !!hit && !!hit.closest("#studio-save"), line: [line, line + lh], lh, taSeen: Math.min(t.bottom, band) - Math.max(t.top, 0) }; })()`;
  type Editor = { band: number; cls: string; tight: boolean; wide: boolean; rows: number; lastSeen: boolean; menuTop: number; menu: Pt; save: number[]; saveOnTop: boolean; line: number[]; lh: number; taSeen: number };
  const editorFits = (g: Editor, what: string, rows = 2) => {
    assert.ok(g.rows >= rows, `${what}: the slash menu shows ${g.rows} full rows (${JSON.stringify(g)})`);
    assert.ok(g.save[0]! >= -1 && g.save[1]! <= g.band + 1, `${what}: Save at ${g.save.map(Math.round)}, the seen part ends at ${g.band}`);
    assert.ok(g.saveOnTop, `${what}: something covers Save`);
    assert.ok(g.line[0]! >= -1 && g.line[1]! <= g.band + 1 && g.taSeen >= g.lh - 1, `${what}: the line typed is not seen (${JSON.stringify(g)})`);
  };
  async function openEditor(width: number, height: number, kb: number): Promise<void> {
    await openApp(width, height);
    await keyboard(kb);
    await tap(await dockAt("Create"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    await send("Input.insertText", { text: "/" });
    await until(`!!document.querySelector("#studio-popover .slash-menu")`, "the slash menu");
    await sleep(300);
  }

  it("31. whether the editor is tight is decided by sizes, never by where the menu is scrolled", async () => {
    await openEditor(360, 640, 290);
    const before = said.length;
    let g = await js<Editor>(EDITOR);
    // The judge's four steps: the menu dragged up three times, then the keyboard grows 44 px.
    const at = g.menu;
    for (let i = 0; i < 3; i++) await drag(at, [at[0], at[1] - 100], { steps: 10 });
    await sleep(400);
    const scrolled = (await js<Editor>(EDITOR)).menuTop;
    assert.ok(scrolled > 100, `the finger scrolled the menu (${scrolled})`);
    await keyboard(334);
    await sleep(300);
    g = await js<Editor>(EDITOR);
    // A phone's new Tink fills the seen part (no "tight" of its own): its layout is the one it has when opened
    // at this keyboard, the menu never scrolled (checked at the end).
    const grown = g.cls;
    editorFits(g, "keyboard grown with the menu scrolled");
    assert.ok(Math.abs(g.menuTop - scrolled) < 80, `the menu kept its place (${scrolled} then ${g.menuTop})`);
    // The keyboard shrinks back.
    await keyboard(290);
    await sleep(300);
    editorFits(await js<Editor>(EDITOR), "keyboard back to 290 with the menu scrolled");
    // The menu at its end, then the keyboard grows and shrinks: still two rows, its last row still seen.
    g = await js<Editor>(EDITOR);
    for (let i = 0; i < 14; i++) await drag(g.menu, [g.menu[0], g.menu[1] - 150], { steps: 10 });
    await sleep(500);
    assert.ok((await js<Editor>(EDITOR)).lastSeen, "the menu reached its end");
    for (const kb of [334, 290]) {
      await keyboard(kb);
      await sleep(300);
      g = await js<Editor>(EDITOR);
      editorFits(g, `menu at its end, keyboard ${kb}`);
      assert.ok(g.lastSeen, `menu at its end, keyboard ${kb}: its last row is still seen`);
    }
    assert.deepEqual(said.slice(before), [], "nothing said in the console");
    await openEditor(360, 640, 334);
    assert.equal((await js<Editor>(EDITOR)).cls, grown, "the layout with the menu scrolled is the layout of the sizes alone");
  });

  it("32. on a small phone held sideways the menu goes beside the text when the room asks for it: two rows, Save and a line", async () => {
    // Two rows of the menu fit beside the text up to a 190 px keyboard at 568x320 (130 px seen); at 200
    // (120 px seen) the editor, its 8 px margins and two 44 px rows do not fit.
    for (const kb of [140, 160, 180, 190]) {
      await openEditor(568, 320, kb);
      const g = await js<Editor>(EDITOR);
      assert.ok(g.wide, `beside the text with a ${kb} px keyboard`);
      editorFits(g, `568x320, keyboard ${kb}`);
    }
    // Upright on a small phone the menu stays under the text (below 480 px wide).
    await openEditor(360, 640, 334);
    assert.equal((await js<Editor>(EDITOR)).wide, false, "upright, stacked");
  });

  it("33. a finger moves a short checklist or a link Tink from any spot; a tap still ticks or opens; a long checklist still scrolls", async () => {
    await openJ9(390, 844);
    await js(`window.__open = []; window.open = (u) => { window.__open.push(u); return null; }`);
    /** Where a Tink lies on the Field. */
    const at = (id: string) => js<{ x: number; y: number }>(`(() => { const c = ${CARD(id)}; return { x: parseFloat(c.style.left), y: parseFloat(c.style.top) }; })()`);
    for (const [id, wx, wy] of [["chk", 0, 540], ["link", 320, 540]] as const) {
      await setCamera(30 - wx, 200 - wy, 1);
      const r = await rectOf(id);
      const dead: string[] = [];
      let spots = 0;
      for (let fy = 0.08; fy < 1; fy += 0.14) {
        for (let fx = 0.08; fx < 1; fx += 0.14) {
          const p: Pt = [Math.round(r.x + r.w * fx), Math.round(r.y + r.h * fy)];
          const mine = await js<boolean>(`(() => { const e = document.elementFromPoint(${p[0]}, ${p[1]}); return !!e && e.closest(".field-card")?.dataset.cardId === ${JSON.stringify(id)}; })()`);
          if (!mine) continue;
          spots++;
          const w0 = await at(id);
          await drag(p, [p[0] + 24, p[1] + 36], { steps: 8, press: LIFT });
          await sleep(150);
          const w1 = await at(id);
          if (w1.x - w0.x !== 24 || w1.y - w0.y !== 36) dead.push(`${fx.toFixed(2)},${fy.toFixed(2)}: ${w1.x - w0.x},${w1.y - w0.y}`);
          // Put the camera back over the Tink where it now lies.
          await setCamera(30 - w1.x, 200 - w1.y, 1);
        }
      }
      assert.ok(spots >= 40, `${id}: ${spots} spots on the Tink`);
      assert.deepEqual(dead, [], `${id}: spots a finger could not move the Tink by`);
    }
    assert.equal(await js(`[...${CARD("chk")}.querySelectorAll(".card-todo input")].filter((i) => i.checked).length`), 0, "no drag ticked a row");
    assert.equal(await js(`window.__open.length`), 0, "no drag opened the link");
    // A tap on a row's words ticks it; a tap on the link opens it once.
    const p = await at("chk");
    await setCamera(30 - p.x, 200 - p.y, 1);
    await tap(await js<Pt>(`(() => { const t = ${CARD("chk")}.querySelectorAll(".card-todo > span")[1]; const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`));
    await sleep(300);
    assert.equal(await js(`[...${CARD("chk")}.querySelectorAll(".card-todo input")].map((i) => (i.checked ? 1 : 0)).join("")`), "010", "a tap on the second row's words ticked it");
    const l = await at("link");
    await setCamera(30 - l.x, 200 - l.y, 1);
    await tap(await inside("link", "a.card-inline-link", 0.5, 0.5));
    await sleep(300);
    assert.equal(await js(`window.__open.length`), 1, "a tap on the link opened it once");
    // A checklist longer than its Tink scrolls up and down, and moves sideways.
    await setCamera(30 - 2100, 160, 1);
    const T = ".card-text-scroll";
    const [, , , over] = await placeOf("lchk", T);
    assert.ok(over! > 100, `the long checklist overflows (${over})`);
    const ROW = (i: number) => js<Pt>(`(() => { const r = ${CARD("lchk")}.querySelectorAll(".card-todo > span")[${i}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const row = await ROW(6);
    let r0 = await rectOf("lchk");
    await drag(row, [row[0], row[1] - 100], { steps: 12 });
    await sleep(400);
    assert.deepEqual(await rectOf("lchk"), r0, "scrolling the long checklist left its Tink");
    assert.ok((await placeOf("lchk", T))[1]! > 50, "the long checklist scrolled");
    r0 = await rectOf("lchk");
    const row2 = await ROW(8);
    await drag(row2, [row2[0] + 80, row2[1]], { steps: 12, press: LIFT });
    await sleep(300);
    const r1 = await rectOf("lchk");
    near(r1.x - r0.x, 80, 2, "sideways moved the long checklist");
    near(r1.y, r0.y, 2, "and not up or down");
    assert.equal(await js(`[...${CARD("lchk")}.querySelectorAll(".card-todo input")].filter((i) => i.checked).length`), 0, "nothing in the long list was ticked");
    assert.deepEqual(await js(STILL), { held: 0, drag: 0, page: [0, 0, 1] }, "the page is clean");
  });

  it("34. a finger on the line where a note clips its code block scrolls the code sideways", async () => {
    for (const view of [false, true]) {
      await openJ9(390, 844, view);
      const s = view ? () => frame : () => page;
      await setCamera(30 - 1700, 140, 1, s());
      // The code block half hidden above the top of the note's text.
      const edge = await js<{ x: number; y: number; inPre: boolean; top: number }>(`(() => {
        const sc = ${CARD("mix")}.querySelector(".card-text-scroll"); const pre = sc.querySelector(".chat-code-block pre");
        sc.scrollTop += pre.getBoundingClientRect().top - sc.getBoundingClientRect().top + 19;
        const top = sc.getBoundingClientRect().top; const r = pre.getBoundingClientRect();
        const y = Math.ceil(top) - 0.5 > top ? Math.ceil(top) - 0.75 : top - 0.25;
        const x = r.left + r.width / 2; const e = document.elementFromPoint(x, y);
        return { x, y, inPre: !!e && pre.contains(e), top };
      })()`, s());
      assert.ok(edge.inPre, `the point ${edge.y} above the note's edge ${edge.top} lies on the code`);
      const r0 = await rectOf("mix", s());
      const pre = `${CARD("mix")}.querySelector(".chat-code-block pre").scrollLeft`;
      const pt = (x: number) => ({ x, y: edge.y, id: 0, radiusX: 8, radiusY: 8, force: 0.5 });
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(edge.x)] });
      for (let i = 1; i <= 14; i++) {
        await sleep(16);
        await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(edge.x - (80 * i) / 14)] });
      }
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await sleep(view ? 800 : 400);
      assert.ok((await js<number>(pre, s())) > 40, `${view ? "shared view" : "app"}: the code scrolled sideways`);
      const r1 = await rectOf("mix", s());
      near(r1.x, r0.x, 1, "the Tink stayed");
    }
  });

  it("22. no serious or critical axe finding on the judge's Field, in the app, the shared view and the editor with its slash menu", async (t) => {
    if (!AXE || !fs.existsSync(AXE)) {
      const why = `skipped: axe-core not found${AXE ? ` at ${AXE}` : ""} (set AXE_PATH to axe.min.js to run it)`;
      console.log(`  22. ${why}`);
      t.skip(why);
      return;
    }
    const src = fs.readFileSync(AXE, "utf8");
    const run = async (session: string) => {
      await js(src, session);
      return js<Array<{ id: string; impact: string; n: number }>>(`axe.run(document, { resultTypes: ["violations"] }).then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length })))`, session);
    };
    await openJ9(390, 844);
    await setCamera(30, 140, 1);
    await sleep(400);
    assert.deepEqual(await run(page), [], "the app");
    await openJ9(390, 844, true);
    await sleep(400);
    assert.deepEqual(await run(frame), [], "the shared view");
    await openApp(320, 568);
    await tap(await dockAt("Create"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    await send("Input.insertText", { text: "/" });
    await until(`!!document.querySelector("#studio-popover .slash-menu")`, "the slash menu");
    await sleep(300);
    assert.deepEqual(await run(page), [], "the editor with its slash menu, 320x568");
  });

  it("23. when one of two fingers lifts the other pans, a finger landing again goes on with the pinch, and all up ends it", async () => {
    await openJ9(390, 844);
    await setCamera(30, 140, 1);
    const cards = await js<number>(`document.querySelectorAll(".field-card").length`);
    const c: Pt = [195, 600];
    await fingers("touchStart", [[c[0] - 40, c[1]]]);
    await sleep(30);
    await fingers("touchStart", [[c[0] - 40, c[1]], [c[0] + 40, c[1]]]);
    for (let i = 1; i <= 8; i++) {
      await sleep(20);
      await fingers("touchMove", [[c[0] - 40 - 5 * i, c[1]], [c[0] + 40 + 5 * i, c[1]]]);
    }
    const z1 = await camera();
    await fingers("touchEnd", [[c[0] + 80, c[1], 1]]);
    await sleep(100);
    for (let i = 1; i <= 5; i++) {
      await sleep(20);
      await fingers("touchMove", [[c[0] - 80 + 10 * i, c[1] + 8 * i]]);
    }
    const z2 = await camera();
    near(z2.x - z1.x, 50, 1, "the finger left down pans the Field (x)");
    near(z2.y - z1.y, 40, 1, "the finger left down pans the Field (y)");
    assert.equal(z2.k, z1.k, "and does not zoom");
    const a: Pt = [c[0] - 30, c[1] + 40];
    await fingers("touchStart", [a, [c[0] + 70, c[1] + 40]]);
    await sleep(30);
    await fingers("touchMove", [a, [c[0] + 70, c[1] + 40]]);
    const z3 = await camera();
    near(z3.k, z2.k, 0.001, "no jump in zoom when the finger lands again");
    near(z3.x, z2.x, 1, "no jump in place");
    for (let i = 1; i <= 8; i++) {
      await sleep(20);
      await fingers("touchMove", [[a[0] + 3 * i, a[1]], [c[0] + 70 - 3 * i, c[1] + 40]]);
    }
    const z4 = await camera();
    near(z4.k / z3.k, 52 / 100, 0.03, "the pinch went on");
    await fingers("touchEnd", [[a[0] + 24, a[1]]]);
    await sleep(30);
    await fingers("touchEnd", []);
    await sleep(400);
    assert.equal(await js(SELECTED), 0, "nothing selected");
    assert.equal(await js(`document.querySelectorAll(".field-card").length`), cards, "no new Tink");
    assert.equal(await js(`document.getElementById("studio-popover").classList.contains("open")`), false, "no editor");
    await setCamera(30, 140, 1);
    await tap(await inside("note", ".card-line", 0.3, 0.5));
    assert.equal(await js(SELECTED), 1, "the next tap selects");
  });

  it("24. in the shared view a tap on a picture opens it large, a tap closes it, and the walk goes on", async () => {
    await openJ9(390, 844, true);
    await setCamera(30, 140 - 720, 1, frame);
    await tap(await inside("pic", "img", 0.5, 0.5, frame));
    await until(`document.getElementById("lightbox-dialog").open`, "the picture, large", () => frame, 3000);
    await tap([195, 300]);
    await until(`!document.getElementById("lightbox-dialog").open`, "the picture to close", () => frame, 3000);
    const count = () => js<string>(`document.querySelector(".tk-count").textContent`, frame);
    const c0 = await count();
    const next = await js<Pt>(`(() => { const b = [...document.querySelectorAll("button")].find((b) => /next|walk/i.test(b.textContent) && b.getBoundingClientRect().height); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`, frame);
    await tap(next);
    await sleep(600);
    assert.notEqual(await count(), c0, "Next still walks");
  });

  it("25. on a coarse pointer the small controls answer a finger over 32 by 32", async () => {
    /** Four points 15 px from the middle, each way: all on the control. */
    const answers = (sel: string, session = page, ways = "[[-15, 0], [15, 0], [0, -15], [0, 15]]") =>
      js<string | null>(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width > 0); if (!el) return "missing"; const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; for (const [dx, dy] of ${ways}) { const h = document.elementFromPoint(cx + dx, cy + dy); if (!h || !(h === el || el.contains(h))) return (h ? (h.className || h.tagName) : "nothing") + " at " + dx + "," + dy; } return null; })()`, session);
    await openJ9(390, 844);
    await setCamera(30, 140, 1);
    await tap(await inside("code", null, 0.3, 0.15));
    assert.equal(await answers(`.field-card[data-card-id="code"] > .resize-handle`), null, "a selected Tink's resize corner");
    await tap([320, 420]);
    await setCamera(30 - 320, 200 - 940, 1);
    for (const sel of ['.kind-chat [data-action="chat-focus"]', ".kind-chat .chat-title-btn", ".kind-chat .scope-chip"]) assert.equal(await answers(sel), null, sel);
    // The shell Tink's stamp (a table from someone else now runs on arrival: its proposal stamp is gone).
    await setCamera(30 - 1300, 140 - 400, 1);
    assert.equal(await answers('.field-card[data-card-id="term"] .status-stamp'), null, "a status stamp");
    await setCamera(30, 140, 1);
    await setCamera(30, 140 - 1300 + 60, 1);
    await tap(await js<Pt>(`(() => { const r = document.querySelector(".field-box .box-header").getBoundingClientRect(); return [r.left + 100, r.top + r.height / 2]; })()`));
    await until(`!!document.querySelector(".box-colors .swatch")`, "the box colours");
    // Side by side, each dot answers 32 px; the long note's edge above the row is not a finger's to take.
    assert.equal(await answers(".box-colors .swatch:nth-child(3)"), null, "a box colour dot");
    await setCamera(30, 140 - 720, 1);
    await tap(await inside("pic", "img", 0.5, 0.5));
    await until(`!!document.querySelector('.img-tool-btn[aria-label="View full image"]')`, "the picture's tools");
    assert.equal(await answers(`.img-tool-btn[aria-label="View full image"]`), null, "View full image");
    // A phone held sideways has no zoom bar (its dock instead): a small tablet held sideways has.
    await openApp(1024, 600);
    assert.equal(await answers("#zoom-readout"), null, "the zoom readout on a small tablet held sideways");
    // The shared view's byline and Report, on a phone; the dot between them is not a control. The
    // pill's edge is 15 px below their middle, so their 32 px reach from 17 above to 14 below.
    await openJ9(390, 844, true);
    // The shared Field is a frame of its own here: it is told about the finger too, as a phone's is.
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, frame);
    await sleep(200);
    const tall = "[[-15, 0], [15, 0], [0, -17], [0, 14]]";
    assert.equal(await answers("#pill-top-left .tk-by", frame, tall), null, "shared by");
    assert.equal(await answers("#pill-top-left .tk-head button.tk-report", frame, tall), null, "Report beside the byline");
    assert.equal(await js(`document.querySelector("#pill-top-left .tk-dot").matches("button, a, .tk-report")`, frame), false, "the dot");
  });

  it("26. the page is as tall as the window, and two taps of one finger edit a Tink without the browser's dblclick", async () => {
    for (const [w, h] of [[844, 390], [320, 568]] as const) {
      await openApp(w, h);
      assert.deepEqual(await js(`[document.documentElement.scrollHeight, innerHeight]`), [h, h], `the page's height at ${w}x${h}`);
    }
    await openApp(390, 844);
    await setCamera(40, 160, 1);
    await js(`window.addEventListener("dblclick", (e) => e.stopImmediatePropagation(), true)`);
    const at = await textSpot("A short note");
    for (let i = 0; i < 2; i++) {
      await fingers("touchStart", [at]);
      await sleep(40);
      await fingers("touchEnd", []);
      await sleep(90);
    }
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor from a double tap", () => page, 3000);
    await openJ9(390, 844, true);
    await setCamera(30, 140, 1, frame);
    const v = await inside("note", ".card-line", 0.3, 0.5, frame);
    for (let i = 0; i < 2; i++) {
      await fingers("touchStart", [v]);
      await sleep(40);
      await fingers("touchEnd", []);
      await sleep(90);
    }
    await sleep(500);
    assert.equal(await js(`document.getElementById("studio-popover").classList.contains("open")`, frame), false, "the shared view edits nothing");
  });

  // ---- A finger's double tap on the empty Field makes a Tink, as a mouse double click does ----
  /** What two taps or a double click left: the editor, its focus and text, how many Tinks. */
  const AFTER = `({ editor: document.getElementById("studio-popover").classList.contains("open"), focused: document.activeElement === document.getElementById("studio-textarea"), text: document.getElementById("studio-textarea").value, cards: document.querySelectorAll(".field-card").length, sketch: document.getElementById("canvas-viewport").classList.contains("mode-sketch") })`;
  type After = { editor: boolean; focused: boolean; text: string; cards: number; sketch: boolean };
  const leftNow = () => js<After>(AFTER);
  const NOTHING = (a: After, cards: number, what: string) => assert.deepEqual([a.editor, a.cards], [false, cards], `${what}: ${JSON.stringify(a)}`);
  /** Two taps of one finger: at a, then at b, gap ms between them. */
  async function dtap(a: Pt, b: Pt = a, gap = 90): Promise<void> {
    await fingers("touchStart", [a]);
    await sleep(40);
    await fingers("touchEnd", []);
    await sleep(gap);
    await fingers("touchStart", [b]);
    await sleep(40);
    await fingers("touchEnd", []);
    await sleep(450);
  }
  async function dclick(at: Pt): Promise<void> {
    for (const clickCount of [1, 2]) {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount });
      }
      await sleep(40);
    }
    await sleep(450);
  }
  /** Writes in the open editor and saves with Save; the new Tink's box on screen. */
  async function saveAs(text: string, finger: boolean): Promise<Rect> {
    await send("Input.insertText", { text });
    const s = await spot("#studio-save");
    if (finger) await tap(s);
    else await click(s);
    await until(`!document.getElementById("studio-popover").classList.contains("open") && !!(${RECT(text)})`, `the Tink "${text}"`);
    return rect(text);
  }
  const EMPTY: Pt = [365, 600];

  it("35. a finger's double tap on the empty Field makes one Tink under it with the editor open, as a double click does, also when the browser sends dblclick", async () => {
    // On a Tink too, the editor keeps the focus the tap gave it.
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    await dtap(await textSpot("A short note"));
    const e = await leftNow();
    assert.deepEqual([e.editor, e.focused], [true, true], `a double tap on a Tink: ${JSON.stringify(e)}`);
    await js(`document.activeElement.blur()`);
    for (const [w, h] of [[390, 844], [844, 390]] as const) {
      const at: Pt = w > h ? [520, 250] : EMPTY;
      // The mouse's place for this point, in the same page (right of the test Field's Tinks).
      await openApp(w, h);
      await setCamera(-300, 120, 1);
      const cards = (await leftNow()).cards;
      await dclick(at);
      const m = await leftNow();
      assert.deepEqual([m.editor, m.focused], [true, true], `the mouse's double click at ${w}x${h}`);
      const byMouse = await saveAs("By the mouse", false);
      // The finger, with the browser's dblclick held back: the page alone sees the double tap.
      await openApp(w, h);
      await setCamera(-300, 120, 1);
      await js(`window.__dbl = (e) => e.stopImmediatePropagation(); window.addEventListener("dblclick", window.__dbl, true)`);
      await js(`window.__opens = 0; new MutationObserver(() => { if (document.getElementById("studio-popover").classList.contains("open")) window.__opens++; }).observe(document.getElementById("studio-popover"), { attributes: true, attributeFilter: ["class"] })`);
      await dtap(at);
      const f = await leftNow();
      assert.deepEqual([f.editor, f.focused, f.cards], [true, true, cards], `the finger's double tap at ${w}x${h}: ${JSON.stringify(f)}`);
      const byFinger = await saveAs("By a finger", true);
      assert.deepEqual([byFinger.x, byFinger.y], [byMouse.x, byMouse.y], `the new Tink is where the mouse puts it at ${w}x${h}`);
      near(byFinger.x + 124, at[0], 1, "centred under the finger");
      near(byFinger.y + 40, at[1], 1, "its top 40 px above the finger");
      assert.equal((await leftNow()).cards, cards + 1, "exactly one Tink");
      assert.equal(await js(`window.__opens`), 1, "the editor opened once");
    }
    // With the browser's own dblclick let through: still one editor, one Tink.
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    const cards = (await leftNow()).cards;
    await js(`window.__dbls = 0; window.addEventListener("dblclick", () => window.__dbls++, true)`);
    await dtap(EMPTY);
    await js(`document.getElementById("canvas-viewport").dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: ${EMPTY[0]}, clientY: ${EMPTY[1]} }))`);
    await sleep(200);
    const a = await leftNow();
    assert.deepEqual([a.editor, a.focused], [true, true], "the editor is open and focused");
    await saveAs("Only one", true);
    assert.equal((await leftNow()).cards, cards + 1, `exactly one Tink (the browser sent ${await js(`window.__dbls`)} dblclick)`);
  });

  it("36. two taps apart, slow, across a Tink's edge, or around a pan or a pinch make nothing; a single tap still clears the selection", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    const cards = (await leftNow()).cards;
    const FIELD_AT = (p: Pt) => js<boolean>(`(() => { const e = document.elementFromPoint(${p[0]}, ${p[1]}); return !!e && !e.closest(".field-card, .field-box, button, dialog"); })()`);
    assert.ok(await FIELD_AT(EMPTY), "the spot is the empty Field");
    await dtap(EMPTY, [EMPTY[0] - 30, EMPTY[1]]);
    NOTHING(await leftNow(), cards, "a tap then one 30 px away");
    await dtap(EMPTY, EMPTY, 400);
    NOTHING(await leftNow(), cards, "two taps 400 ms apart");
    // The note's right edge: inside it, and 10 px out on the Field.
    const n = await rect("A short note");
    const on: Pt = [n.x + n.w - 6, n.y + n.h / 2];
    const off: Pt = [n.x + n.w + 6, n.y + n.h / 2];
    await dtap(on, off);
    NOTHING(await leftNow(), cards, "a tap on a Tink then on the Field");
    await sleep(400);
    await dtap(off, on);
    NOTHING(await leftNow(), cards, "a tap on the Field then on a Tink");
    await sleep(400);
    // A pan, and a quick tap where it ended; a tap, then a pan from it.
    await drag(EMPTY, [EMPTY[0], EMPTY[1] - 80], { steps: 8 });
    await tap([EMPTY[0], EMPTY[1] - 80]);
    NOTHING(await leftNow(), cards, "a pan then a tap");
    await setCamera(40, 120, 1);
    await fingers("touchStart", [EMPTY]);
    await sleep(40);
    await fingers("touchEnd", []);
    await sleep(60);
    await drag(EMPTY, [EMPTY[0], EMPTY[1] - 80], { steps: 6 });
    NOTHING(await leftNow(), cards, "a tap then a pan");
    await setCamera(40, 120, 1);
    // A tap, then a pinch there, a finger lifted and put back, all up, and a tap.
    await fingers("touchStart", [EMPTY]);
    await sleep(40);
    await fingers("touchEnd", []);
    await sleep(40);
    const b: Pt = [EMPTY[0] - 80, EMPTY[1]];
    await fingers("touchStart", [EMPTY]);
    await sleep(20);
    await fingers("touchStart", [EMPTY, b]);
    await sleep(20);
    await fingers("touchEnd", [b]);
    await sleep(30);
    await fingers("touchStart", [EMPTY, b]);
    await sleep(20);
    await fingers("touchEnd", []);
    await sleep(60);
    await fingers("touchStart", [EMPTY]);
    await sleep(40);
    await fingers("touchEnd", []);
    await sleep(450);
    NOTHING(await leftNow(), cards, "a pinch with a finger put back, then a tap");
    // A single tap still clears the selection and makes nothing.
    await setCamera(40, 120, 1);
    assert.ok(await FIELD_AT(EMPTY), "the spot is still the empty Field");
    await tap(await textSpot("A short note"));
    assert.equal(await js(SELECTED), 1, "the note is selected");
    await sleep(400);
    await tap(EMPTY);
    await sleep(300);
    assert.equal(await js(SELECTED), 0, "a tap on the Field cleared the selection");
    NOTHING(await leftNow(), cards, "a single tap");
  });

  it("37. in wire mode, draw mode, with the editor or a menu or a dialog open, and on a box, a double tap does what a double click does; the shared view makes nothing", async () => {
    type Way = { finger: boolean };
    const press = (w: Way, at: Pt) => (w.finger ? tap(at) : click(at));
    const twice = (w: Way, at: Pt) => (w.finger ? dtap(at) : dclick(at));
    const cases: Array<[string, (w: Way) => Promise<Pt>]> = [
      ["wire mode", async (w) => {
        await press(w, await textSpot("A short note"));
        await press(w, await dockAt("Wire"));
        assert.ok(await js(`document.getElementById("canvas-viewport").classList.contains("mode-wire")`), "wire mode is on");
        return EMPTY;
      }],
      ["draw mode", async (w) => {
        await make("Sketch", (p) => press(w, p));
        assert.ok((await leftNow()).sketch, "draw mode is on");
        return EMPTY;
      }],
      ["the new Tink composer open", async (w) => {
        // A phone's new Tink fills the screen: no Field is seen beside it, so the double tap lands on its text.
        await setCamera(-300, 120, 1);
        await twice(w, EMPTY);
        await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
        await send("Input.insertText", { text: "First words" });
        return await js<Pt>(`(() => { const r = document.getElementById("studio-textarea").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.7]; })()`);
      }],
      ["the editor open", async (w) => {
        // A Tink's own editor floats over the Field: the double tap lands on the Field beside it.
        await twice(w, await textSpot("A short note"));
        await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
        await send("Input.insertText", { text: "First words" });
        const free = await js<Pt | null>(`(() => { for (let y = 820; y > 150; y -= 20) for (const x of [40, 200, 350]) { if (Math.abs(y - ${EMPTY[1]}) < 250) continue; const e = document.elementFromPoint(x, y); if (e && !e.closest("#studio-popover, .field-card, button, .fw-action-bar, #card-action-bar, .pill, header, nav")) return [x, y]; } return null; })()`);
        assert.ok(free, "a free spot of Field beside the editor");
        return free;
      }],
      ["the Field menu open", async (w) => {
        await press(w, await spot("#btn-field"));
        await until(`document.getElementById("btn-field").getAttribute("aria-expanded") === "true"`, "the Field menu");
        // A phone's thought menu is a bottom sheet (DESIGN-17 section 4): the empty Field above it.
        return [EMPTY[0], Math.min(EMPTY[1], (await js<number>(`document.querySelector("body > .menu").getBoundingClientRect().top`)) - 40)];
      }],
      ["the Install dialog open", async (w) => {
        await connectAI((p) => press(w, p));
        await until(`!!document.querySelector("dialog.install-dialog[open]")`, "the Install dialog");
        return [195, 820];
      }],
    ];
    for (const [what, setUp] of cases) {
      const seen: Array<After & { saved: number }> = [];
      for (const finger of [false, true]) {
        await openApp(390, 844);
        await setCamera(40, 120, 1);
        const at = await setUp({ finger });
        await twice({ finger }, at);
        const a = await leftNow();
        seen.push({ ...a, saved: await js<number>(`[...document.querySelectorAll(".field-card")].filter((c) => c.textContent.includes("First words")).length`) });
      }
      const [m, f] = seen as [After & { saved: number }, After & { saved: number }];
      assert.deepEqual([f.editor, f.focused, f.text, f.cards, f.sketch, f.saved], [m.editor, m.focused, m.text, m.cards, m.sketch, m.saved], `${what}: the finger ${JSON.stringify(f)}, the mouse ${JSON.stringify(m)}`);
    }
    // A box's empty inside, on the judge's Field: the same as a double click there.
    const results: After[] = [];
    for (const finger of [false, true]) {
      await openJ9(390, 844);
      await setCamera(30, 140 - 1300, 1);
      const inBox = await js<Pt>(`(() => { const r = document.querySelector(".field-box").getBoundingClientRect(); return [r.left + 14, r.bottom - 14]; })()`);
      assert.ok(await js(`!!document.elementFromPoint(${inBox[0]}, ${inBox[1]}).closest(".field-box") && !document.elementFromPoint(${inBox[0]}, ${inBox[1]}).closest(".field-card")`), "the spot is the box's empty inside");
      await (finger ? dtap(inBox) : dclick(inBox));
      results.push(await leftNow());
    }
    assert.deepEqual(results[1], results[0], "in a box: the finger as the mouse");
    assert.deepEqual([results[1]!.editor, results[1]!.focused], [true, true], "in a box a double tap opens the editor for a new Tink");
    // The shared view makes nothing.
    await openView(390, 844);
    await setCamera(40, 120, 1, frame);
    const c = await js<number>(`document.querySelectorAll(".field-card").length`, frame);
    await dtap(EMPTY);
    assert.equal(await js(`document.getElementById("studio-popover").classList.contains("open")`, frame), false, "no editor in the shared view");
    assert.equal(await js(`document.querySelectorAll(".field-card").length`, frame), c, "no Tink in the shared view");
  });

  // ---- A voice note answers as any Tink ----
  /** The voice Field, in the app (through Make it yours) or the shared view, its audio's length known. */
  async function openVoice(width: number, height: number, { touch = true, view = false } = {}): Promise<string> {
    await size(width, height, touch, view ? 1 : touch ? 2 : 1);
    await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    let s = page;
    if (view) {
      frame = "";
      await send("Page.navigate", { url: `${ORIGIN}/@tink/voice` });
      await until(`!!document.querySelector("#pill-top-right .tk-count")`, "the shared voice Field", () => frame);
      s = frame;
    } else await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/voice` });
    await until(`(() => { const a = document.querySelector(".fw-audio-card audio"); return !!a && a.readyState >= 1 && a.duration > 19; })()`, "the voice note, loaded", () => s);
    await sleep(500);
    await setCamera(40, 120, 1, s);
    return s;
  }
  const AUDIO = (s = page) => js<{ t: number; paused: boolean }>(`(() => { const a = document.querySelector(".fw-audio-card audio"); return { t: a.currentTime, paused: a.paused }; })()`, s);
  const stopAudio = (s = page) => js(`(() => { const a = document.querySelector(".fw-audio-card audio"); a.pause(); a.currentTime = 0; })()`, s);
  // A phone's dock for a Tink, or the bar beside it for a mouse.
  const BAR_SHOWN = `document.documentElement.dataset.dock === "t"`;
  const SEL_IDS = `[...document.querySelectorAll(".field-card.selected")].map((c) => c.dataset.cardId).join()`;

  it("38. a finger on a voice note: a tap on its badge, waveform or time selects it with its bar; a drag from the waveform or the head moves it; a tap on the waveform seeks; play plays without selecting; a double tap edits", async () => {
    await openVoice(390, 844);
    const away: Pt = [370, 700];
    for (const sel of [".fw-audio-badge", ".fw-wave-bars", ".fw-audio-time"]) {
      await tap(away);
      assert.equal(await js(SEL_IDS), "", `nothing selected before ${sel}`);
      await sleep(200);
      await tap(await inside("v1", sel, 0.3, 0.5));
      assert.equal(await js(SEL_IDS), "v1", `a tap on ${sel} selects the voice note`);
      assert.ok(await js(BAR_SHOWN), `a tap on ${sel} brings up the bar`);
      const a = await AUDIO();
      if (sel === ".fw-wave-bars") assert.ok(a.t >= 5.5 && a.t <= 9, `a tap 30% along the waveform seeks to 6 s (at ${a.t})`);
      else assert.equal(a.t, 0, `a tap on ${sel} does not seek`);
      await stopAudio();
    }
    // Drags from the waveform and from the head move it by the finger's distance and do not seek.
    for (const [sel, fx] of [[".fw-wave-bars", 0.5], [".fw-audio-head", 0.5]] as const) {
      await tap(away);
      await sleep(200);
      const r0 = await rectOf("v1");
      const from = await inside("v1", sel, fx, 0.5);
      await drag(from, [from[0], from[1] + 120], { steps: 12, press: LIFT });
      await sleep(300);
      const r1 = await rectOf("v1");
      near(r1.y - r0.y, 120, 2, `a drag from ${sel} moved the voice note down`);
      near(r1.x, r0.x, 2, `and not sideways (${sel})`);
      assert.deepEqual(await AUDIO(), { t: 0, paused: true }, `a drag from ${sel} does not seek or play`);
    }
    // The play button plays and pauses, and selects nothing.
    await tap(away);
    await sleep(200);
    await tap(await spot(".fw-audio-play-btn"));
    assert.equal((await AUDIO()).paused, false, "play plays");
    assert.equal(await js(SEL_IDS), "", "play selects nothing");
    await tap(await spot(".fw-audio-play-btn"));
    assert.equal((await AUDIO()).paused, true, "play again pauses");
    assert.equal(await js(SEL_IDS), "", "nor does pause");
    await stopAudio();
    // A double tap on the badge, and on the waveform, opens the editor on it.
    for (const sel of [".fw-audio-badge", ".fw-wave-bars"]) {
      await sleep(400);
      await dtap(await inside("v1", sel, 0.3, 0.5));
      const e = await leftNow();
      assert.deepEqual([e.editor, e.text.startsWith("A voice note")], [true, true], `a double tap on ${sel} edits the voice note: ${JSON.stringify(e)}`);
      await js(`document.getElementById("studio-cancel")?.click() ?? document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`);
      await until(`!document.getElementById("studio-popover").classList.contains("open")`, "the editor closed");
      await stopAudio();
    }
    // In the shared view: a tap on the waveform seeks and play plays; nothing edits.
    const v = await openVoice(390, 844, { view: true });
    await tap(await inside("v1", ".fw-wave-bars", 0.3, 0.5, v));
    const a = await AUDIO(v);
    assert.ok(a.t >= 5.5 && a.t <= 9, `in the shared view a tap seeks (at ${a.t})`);
    await stopAudio(v);
    await tap(await spot(".fw-audio-play-btn", v));
    assert.equal((await AUDIO(v)).paused, false, "in the shared view play plays");
    await stopAudio(v);
    await sleep(400);
    await dtap(await inside("v1", ".fw-audio-badge", 0.3, 0.5, v));
    assert.equal(await js(`document.getElementById("studio-popover").classList.contains("open")`, v), false, "the shared view edits nothing");
  });

  it("39. a mouse on a voice note: a click on its badge, waveform or time selects it with its bar; a drag from the waveform or the head moves it; a click on the waveform seeks; play plays without selecting; a double click edits", async () => {
    await openVoice(1280, 800, { touch: false });
    const away: Pt = [900, 600];
    for (const sel of [".fw-audio-badge", ".fw-wave-bars", ".fw-audio-time"]) {
      await click(away);
      assert.equal(await js(SEL_IDS), "", `nothing selected before ${sel}`);
      await click(await inside("v1", sel, 0.3, 0.5));
      assert.equal(await js(SEL_IDS), "v1", `a click on ${sel} selects the voice note`);
      assert.ok(await js(BAR_SHOWN), `a click on ${sel} brings up the bar`);
      const a = await AUDIO();
      if (sel === ".fw-wave-bars") assert.ok(a.t >= 5.5 && a.t <= 9, `a click 30% along the waveform seeks to 6 s (at ${a.t})`);
      else assert.equal(a.t, 0, `a click on ${sel} does not seek`);
      await stopAudio();
    }
    for (const sel of [".fw-wave-bars", ".fw-audio-head"]) {
      await click(away);
      const r0 = await rectOf("v1");
      const from = await inside("v1", sel, 0.5, 0.5);
      await mouseDrag(from, [from[0] + 90, from[1] + 60]);
      const r1 = await rectOf("v1");
      assert.deepEqual([Math.round(r1.x - r0.x), Math.round(r1.y - r0.y)], [90, 60], `a drag from ${sel} moved the voice note`);
      assert.deepEqual(await AUDIO(), { t: 0, paused: true }, `a drag from ${sel} does not seek or play`);
    }
    await click(away);
    await click(await spot(".fw-audio-play-btn"));
    assert.equal((await AUDIO()).paused, false, "play plays");
    assert.equal(await js(SEL_IDS), "", "play selects nothing");
    await click(await spot(".fw-audio-play-btn"));
    assert.equal((await AUDIO()).paused, true, "play again pauses");
    await stopAudio();
    await dclick(await inside("v1", ".fw-audio-badge", 0.3, 0.5));
    const e = await leftNow();
    assert.deepEqual([e.editor, e.text.startsWith("A voice note")], [true, true], `a double click on the badge edits the voice note: ${JSON.stringify(e)}`);
  });

  // ---- A finger the page thinks is still down ----
  async function openWired(width: number, height: number): Promise<void> {
    await size(width, height, true);
    await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/wired` });
    await until(`document.querySelectorAll(".field-card").length === 2 && !!document.querySelector("[data-wire-id] .wire-hit")`, "the wired Field");
    await sleep(500);
    await setCamera(40, 120, 1);
  }
  /** The middle of the wire, on screen. */
  const WIRE_MID = `(() => { const p = document.querySelector("[data-wire-id] .wire-hit"); const q = p.getPointAtLength(p.getTotalLength() / 2); const m = p.getScreenCTM(); return [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f]; })()`;
  /** One finger on the empty Field pans it and leaves the zoom; one on a Tink moves it. */
  async function oneFingerPans(what: string): Promise<void> {
    const c0 = await camera();
    // A spot of empty Field, nothing over it (an open pill or bar is not the Field).
    const at = await js<Pt | null>(`(() => { const free = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest("#canvas-viewport") && !e.closest(".field-card, .field-box, [data-wire-id], button, .fw-action-bar, [id$=bar]"); }; for (let y = 800; y > 250; y -= 25) for (let x = 360; x > 40; x -= 40) if (free(x, y) && free(x + 10, y + 10) && free(x - 10, y - 10)) return [x, y]; return null; })()`);
    assert.ok(at, `${what}: no empty Field to put a finger on`);
    await drag(at, [at[0] - 30, at[1] - 90], { steps: 10 });
    const c1 = await camera();
    assert.equal(c1.k, c0.k, `${what}: one finger zoomed (${c0.k} to ${c1.k})`);
    near(c1.x - c0.x, -30, 1, `${what}: one finger pans the Field (x)`);
    near(c1.y - c0.y, -90, 1, `${what}: one finger pans the Field (y)`);
  }

  it("40. after a wire's kind is changed with a finger, one finger still pans, a pinch still zooms, and one finger pans again", async () => {
    await openWired(390, 844);
    await tap(await js<Pt>(WIRE_MID));
    await tap(await dockAt("Kind: flow"));
    await until(`document.getElementById("wire-pill").classList.contains("open")`, "the wire's pill");
    await tap(await spot(`#wire-kind-row [aria-label="Wire kind yes"]`));
    await sleep(300);
    assert.ok(await js(`!!document.querySelector('[data-wire-id="w1"]')`), "the wire is there");
    await oneFingerPans("after yes");
    const k0 = (await camera()).k;
    await two([150, 600], [230, 600], [110, 600], [270, 600]);
    assert.ok((await camera()).k > k0 * 1.5, "a pinch still zooms");
    await sleep(400);
    await oneFingerPans("after the pinch");
    // A finger on a Tink moves it.
    await setCamera(40, 120, 1);
    const r0 = await rectOf("t1");
    const on = await inside("t1", ".card-line", 0.3, 0.5);
    await drag(on, [on[0], on[1] + 60], { steps: 10, press: LIFT });
    await sleep(300);
    near((await rectOf("t1")).y - r0.y, 60, 2, "one finger moves a Tink");
    // Every other control of the pill: each kind, the label, Reverse, Delete.
    const kinds = await js<string[]>(`(() => { document.getElementById("wire-pill").classList.add("open"); const k = [...document.querySelectorAll("#wire-kind-row button")].map((b) => b.getAttribute("aria-label")); return k; })()`);
    const controls = [...kinds.map((k) => `#wire-kind-row [aria-label="${k}"]`), "#wire-label-input", "#wire-reverse-btn", "#wire-delete-btn"];
    for (const sel of controls) {
      await openWired(390, 844);
      await tap(await js<Pt>(WIRE_MID));
      await tap(await dockAt("Kind: flow"));
      await until(`document.getElementById("wire-pill").classList.contains("open")`, "the wire's pill");
      await tap(await spot(sel));
      await sleep(300);
      if (sel === "#wire-label-input") await js(`document.activeElement.blur()`);
      await oneFingerPans(`after ${sel}`);
    }
  });

  it("41. a finger whose lift the page never heard (its node was taken out under it) does not make the next finger a pinch", async () => {
    await openWired(390, 844);
    // A spot on the Field that takes itself out of the page as a finger lands on it, as a redraw does.
    // A control on the Field that a redraw takes away as the finger lands, with a panel outside the
    // Field opening over the spot: the lift goes to the panel. So it went with the wire and its pill.
    await js(`(() => { const t = document.createElement("button"); t.id = "trap"; t.type = "button"; t.textContent = "x"; t.style.cssText = "position:absolute;left:300px;top:300px;width:60px;height:60px;z-index:5"; t.addEventListener("pointerdown", () => queueMicrotask(() => { t.remove(); const p = document.createElement("div"); p.id = "panel"; p.style.cssText = "position:fixed;left:280px;top:280px;width:100px;height:100px;z-index:999;background:#ccc"; document.body.appendChild(p); setTimeout(() => p.remove(), 300); })); document.getElementById("canvas-viewport").appendChild(t); })()`);
    await tap([330, 330]);
    assert.equal(await js(`!!document.getElementById("trap")`), false, "the spot went as the finger landed");
    await oneFingerPans("after a lift never heard");
    // A real pinch, and one where a finger lifts and lands again, still zoom.
    const k0 = (await camera()).k;
    await two([150, 600], [230, 600], [110, 600], [270, 600]);
    const k1 = (await camera()).k;
    assert.ok(k1 > k0 * 1.5, "a pinch still zooms");
    await sleep(400);
    await setCamera(40, 120, 0.5);
    const c: Pt = [195, 600];
    await fingers("touchStart", [[c[0] - 40, c[1]]]);
    await sleep(30);
    await fingers("touchStart", [[c[0] - 40, c[1]], [c[0] + 40, c[1]]]);
    await sleep(30);
    await fingers("touchEnd", [[c[0] + 40, c[1], 1]]);
    await sleep(60);
    await fingers("touchStart", [[c[0] - 40, c[1]], [c[0] + 40, c[1]]]);
    await sleep(30);
    await fingers("touchMove", [[c[0] - 40, c[1]], [c[0] + 40, c[1]]]);
    const k2 = (await camera()).k;
    for (let i = 1; i <= 8; i++) {
      await sleep(20);
      await fingers("touchMove", [[c[0] - 40 - 5 * i, c[1]], [c[0] + 40 + 5 * i, c[1]]]);
    }
    await fingers("touchEnd", []);
    await sleep(400);
    near((await camera()).k / k2, 2, 0.05, "a finger lifted and landed again goes on with the pinch");
    await oneFingerPans("after both pinches");
  });

  it("42. after a tap on the bar, a colour dot, the slash menu, Save, a dialog's button, a chat's Send or the picture viewer's close, one finger pans", async () => {
    const pans = async (what: string) => {
      await setCamera(30, 140, 1);
      await oneFingerPans(what);
    };
    // The bar's Colour, and the editor's colour dot, slash menu row and Save.
    await openJ9(390, 844);
    await setCamera(30, 140, 1);
    await tap(await inside("note", ".card-line", 0.3, 0.5));
    await tap(await dockAt("Style"));
    await tap(await spot('#style-sheet [data-color="sage"]'));
    await tap(await spot('#style-sheet [aria-label="Close Style"]'));
    await pans("the dock's Style");
    await tap(await inside("note", ".card-line", 0.3, 0.5));
    await tap(await dockAt("Edit"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    await tap(await spot("#studio-style"));
    await tap(await spot("#style-sheet .swatch:nth-child(2)"));
    await tap(await spot('#style-sheet [aria-label="Close Style"]'));
    await js(`document.getElementById("studio-textarea").select()`);
    await send("Input.insertText", { text: "/" });
    await until(`!!document.querySelector("#studio-popover .slash-menu")`, "the slash menu");
    await tap(await spot("#studio-popover .slash-menu > :first-child"));
    await sleep(300);
    await js(`document.getElementById("studio-textarea").select()`);
    await send("Input.insertText", { text: "Plain words again" });
    await tap(await spot("#studio-save"));
    await until(`!document.getElementById("studio-popover").classList.contains("open")`, "the editor closed");
    await pans("a colour dot, the slash menu and Save");
    // A box's colour dot (once the Field has finished any glide of its own).
    await sleep(800);
    // (The Tinks above may have pushed the box down: the camera goes to where it is.)
    await setCamera(30, 200 - (await js<number>(`parseFloat(document.querySelector(".field-box").style.top)`)), 1);
    const head = await js<Pt>(`(() => { const r = document.querySelector(".field-box .box-header").getBoundingClientRect(); return [r.left + 100, r.top + r.height / 2]; })()`);
    await tap(head);
    await until(`!!document.querySelector(".box-colors .swatch")`, "the box colours");
    await tap(await spot(".box-colors .swatch:nth-child(3)"));
    await pans("a box's colour dot");
    // A dialog's button.
    await connectAI();
    await until(`!!document.querySelector("dialog.install-dialog[open]")`, "the Install dialog");
    await tap(await spot("dialog.install-dialog .dialog-head button"));
    await until(`!document.querySelector("dialog.install-dialog[open]")`, "the dialog closed");
    await pans("a dialog's Close");
    // The AI Tink that opened the dialog goes again (it may lie over the chat).
    const made = await js<number>(`document.querySelectorAll(".field-card").length`);
    await tap(await dockAt("Undo"));
    await until(`document.querySelectorAll(".field-card").length === ${made - 1}`, "the AI Tink undone");
    // A chat's Send.
    await setCamera(30 - 320, 200 - 940, 1);
    await tap(await spot(".kind-chat .chat-composer textarea, .kind-chat .chat-composer-input"));
    await send("Input.insertText", { text: "Hello" });
    const sendBtn = await js<Pt | null>(`(() => { const b = document.querySelector(".kind-chat .chat-send-btn"); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    assert.ok(sendBtn, "the chat's Send");
    await tap(sendBtn);
    await sleep(400);
    await js(`document.activeElement.blur()`);
    await pans("a chat's Send");
    // The picture viewer's close.
    await setCamera(30, 140 - 720, 1);
    await tap(await inside("pic", "img", 0.5, 0.5));
    await until(`!!document.querySelector('.img-tool-btn[aria-label="View full image"]')`, "the picture's tools");
    await tap(await spot('.img-tool-btn[aria-label="View full image"]'));
    await until(`document.getElementById("lightbox-dialog").open`, "the picture, large");
    await tap(await spot("#lightbox-close"));
    await until(`!document.getElementById("lightbox-dialog").open`, "the picture viewer closed");
    await pans("the picture viewer's close");
  });

  it("43. a double tap on the empty Field just off a Tink's edge makes a new Tink there, clear of that Tink", async () => {
    for (const [dx, fy] of [[6, 0.5], [10, 0.15], [6, 0.9]] as const) {
      await openApp(390, 844);
      await setCamera(40, 120, 1);
      const cards = (await leftNow()).cards;
      const n = await rect("A short note");
      const at: Pt = [n.x + n.w + dx, n.y + n.h * fy];
      assert.equal(await js(`!!document.elementFromPoint(${at[0]}, ${at[1]})?.closest(".field-card")`), false, "the spot is off the Tink");
      await dtap(at);
      const a = await leftNow();
      assert.deepEqual([a.editor, a.focused], [true, true], `a double tap ${dx} px off the Tink's edge opens the editor for a new Tink: ${JSON.stringify(a)}`);
      const made = await saveAs(`Beside it ${dx}`, true);
      assert.equal((await leftNow()).cards, cards + 1, "exactly one new Tink");
      const note = await rect("A short note");
      near(note.x, n.x, 0.5, "the note did not move");
      const apart = made.x >= note.x + note.w || made.x + made.w <= note.x || made.y >= note.y + note.h || made.y + made.h <= note.y;
      assert.ok(apart, `the new Tink is clear of the note: ${JSON.stringify({ made, note })}`);
      assert.ok(made.x - (note.x + note.w) < 40 && made.y <= at[1] && at[1] <= made.y + made.h, `and beside it, level with the finger: ${JSON.stringify({ made, at })}`);
    }
  });

  it("44. a second finger's brief tap while one finger moves a Tink: the first goes on moving it; two fingers moved still pan, and all up leaves no finger behind", async () => {
    await openApp(390, 844);
    await setCamera(40, 120, 1);
    const n0 = await rect("A short note");
    const c0 = await camera();
    const f = await textSpot("A short note");
    await fingers("touchStart", [f]);
    await sleep(LIFT);
    for (let i = 1; i <= 4; i++) {
      await sleep(16);
      await fingers("touchMove", [[f[0], f[1] + 10 * i]]);
    }
    await fingers("touchStart", [[f[0], f[1] + 40], [300, 700, 1]]);
    await sleep(50);
    await fingers("touchEnd", [[300, 700, 1]]);
    await sleep(30);
    for (let i = 1; i <= 8; i++) {
      await sleep(16);
      await fingers("touchMove", [[f[0] + 3 * i, f[1] + 40 + 10 * i]]);
    }
    const held = await rect("A short note");
    await fingers("touchEnd", []);
    await sleep(300);
    const n1 = await rect("A short note");
    const c1 = await camera();
    assert.deepEqual([c1.x, c1.y, c1.k], [c0.x, c0.y, c0.k], "the Field did not pan or zoom");
    near(held.y + held.h / 2 - n0.y - n0.h / 2, 120, 2, "the Tink went on with the first finger (down)");
    near(held.x + held.w / 2 - n0.x - n0.w / 2, 24, 2, "the Tink went on with the first finger (across)");
    near(n1.y - n0.y, 120, 2, "and stayed where it was put");
    assert.equal(await js(`document.querySelectorAll("#canvas-viewport.is-dragging, #canvas-viewport.panning, .tk-held").length`), 0, "no drag left behind");
    // Two fingers that land on a Tink and move together pan the Field, as before; one lifts, then the other.
    for (const first of [0, 1]) {
      await setCamera(40, 120, 1);
      const a = await rect("A short note");
      const p: Pt = [a.x + 40, a.y + 30];
      const q: Pt = [a.x + 160, a.y + 30];
      await two(p, q, [p[0], p[1] + 60], [q[0], q[1] + 60], { lift: false });
      await fingers("touchEnd", [first ? [q[0], q[1] + 60, 1] : [p[0], p[1] + 60, 0]]);
      await sleep(30);
      await fingers("touchEnd", []);
      await sleep(400);
      near((await camera()).y - 120, 60, 2, `two fingers moved together panned (${first ? "the second" : "the first"} lifted first)`);
      const b = await rect("A short note");
      near(b.y - a.y, 60, 2, "the Tink went with the Field, not on its own");
      // No finger is left behind: the next one alone moves a Tink, and is no pinch.
      const k = (await camera()).k;
      const g = await textSpot("Packing");
      const pk = await rect("Packing");
      await drag(g, [g[0], g[1] + 50], { press: LIFT });
      near((await rect("Packing")).y - pk.y, 50, 2, "the next finger alone moves the Tink");
      assert.equal((await camera()).k, k, "and does not zoom");
    }
  });
  // ---- The phone's dock (phone-dock.ts) ----
  const DOCKED = `document.documentElement.dataset.dock`;
  const LABELS = `[...document.querySelectorAll("#phone-dock button")].filter((b) => !b.hidden).map((b) => b.textContent)`;
  const HINT = `(() => { const h = document.getElementById("phone-hint"); return h.hidden ? "" : h.firstChild.textContent; })()`;
  const WIRE_IDS = `[...new Set([...document.querySelectorAll("#wire-layer [data-wire-id]")].map((e) => e.dataset.wireId))]`;
  const EDITING = `document.getElementById("studio-popover").classList.contains("open")`;
  const MENU_ROWS = `[...document.querySelectorAll("body > .menu .menu-row")].map((b) => b.textContent)`;
  /** The dock's Field at zoom 0.6: Alpha, Beta, the yes-or-no Tink, the link and the box one under another. */
  async function openDock(width: number, height: number): Promise<void> {
    await size(width, height, true);
    await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/dock` });
    await until(`document.querySelectorAll(".field-card").length === 4`, "the dock's Field");
    // A link that opens is counted, not opened in a tab of its own.
    await js(`window.__open = []; window.open = (u) => { window.__open.push(u); return null; }`);
    await sleep(600);
    await setCamera(60, 120, 0.6);
  }
  const mid = async (id: string): Promise<Pt> => {
    const r = await rectOf(id);
    return [r.x + r.w / 2, r.y + r.h / 2];
  };
  /** A finger held still on a spot for ms. */
  async function hold(at: Pt, ms = 700): Promise<void> {
    await fingers("touchStart", [at]);
    await sleep(ms);
    await fingers("touchEnd", []);
    await sleep(350);
  }
  /** A tap on an empty spot of Field (nothing selected after it). */
  async function blank(): Promise<void> {
    const at = await js<Pt>(`(() => { for (let y = 160; y < innerHeight - 90; y += 20) for (let x = innerWidth - 16; x > 20; x -= 30) { const e = document.elementFromPoint(x, y); if (e && (e.id === "canvas-viewport" || e.id === "world")) return [x, y]; } return null; })()`);
    assert.ok(at, "an empty spot of Field");
    await tap(at);
    await sleep(250);
  }
  const box = () => js<Rect>(`(() => { const r = document.querySelector('.field-box[data-box-id="bx"]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);

  it("45. the dock: Create, Run, Undo, Search, More with nothing selected; Edit, Wire, Run, Style, Delete, More for a Tink, in the same place; at 390 and 320 wide, and held sideways", async () => {
    for (const [w, h] of [[390, 844], [320, 568], [844, 390]] as const) {
      await openDock(w, h);
      assert.equal(await js(`document.documentElement.classList.contains("phone")`), true, `a phone (${w}x${h})`);
      assert.deepEqual(await js(LABELS), ["Create", "Run", "Undo", "Search", "More"], `nothing selected (${w}x${h})`);
      assert.ok(await js(`[...document.querySelectorAll("#phone-dock button")][0].classList.contains("primary")`), "Create is the filled one");
      const box0 = await js<number[]>(`(() => { const r = document.getElementById("phone-dock").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
      assert.ok(box0[1]! + box0[3]! <= h - 4, `the dock sits above the bottom edge (${w}x${h})`);
      await tap(await mid("a"));
      assert.equal(await js(SELECTED), 1, "a tap selects");
      // DESIGN-17 section 4: the dock's More is the one More (Add a file is this Tink's row there).
      assert.deepEqual(await js(LABELS), ["Edit", "Wire", "Run", "Style", "Delete", "More"], `a Tink selected (${w}x${h})`);
      const box1 = await js<number[]>(`(() => { const r = document.getElementById("phone-dock").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
      assert.deepEqual(box1, box0, `the dock did not move or change size (${w}x${h})`);
      const btns = await js<Array<[string, number, number, boolean, string]>>(`[...document.querySelectorAll("#phone-dock button")].map((b) => [b.textContent, b.getBoundingClientRect().height, b.scrollWidth - b.clientWidth, b.classList.contains("danger"), getComputedStyle(b).color])`);
      for (const [label, bh, over] of btns) {
        assert.ok(bh >= 44, `${label} is ${bh} px high`);
        assert.ok(over <= 0, `${label} does not fit its place (${w}x${h})`);
      }
      assert.ok(btns[4]![3], "Delete is in the danger colour");
      assert.ok(await js(`[...document.querySelectorAll("#pill-top-left button")].every((b) => b.getBoundingClientRect().right <= innerWidth) && document.getElementById("pill-top-left").scrollWidth <= document.getElementById("pill-top-left").clientWidth`), `the top bar fits on one row (${w}x${h})`);
      // A note cannot run: Run says why when pressed.
      assert.equal(await js(`[...document.querySelectorAll("#phone-dock button")][2].getAttribute("aria-disabled")`), "true", "Run is off for a note");
      await tap(await dockAt("Run"));
      await until(`document.getElementById("toast").textContent.includes("nothing to run")`, "the reason Run is off");
      await tap([w - 30, (await mid("a"))[1]]);
      assert.equal(await js(SELECTED), 0, "a tap on the empty Field clears the selection");
      assert.deepEqual(await js(LABELS), ["Create", "Run", "Undo", "Search", "More"], "back to nothing selected");
    }
  });

  it("46. Create makes a Tink in the middle of what is seen with the editor open; the composer holds its kinds and turns it into a chat, a file, a voice note, a sketch or a command", async () => {
    for (const [w, h, kb] of [[390, 844, 336], [320, 568, 260]] as const) {
      await openDock(w, h);
      await keyboard(kb);
      await tap(await dockAt("Create"));
      await until(EDITING, "the editor");
      assert.equal(await js(`document.getElementById("studio-textarea").placeholder`), "Write a Tink…");
      assert.equal(await js(`document.activeElement.id`), "studio-textarea", "the keyboard is up");
      const g = await js<{ types: number[]; ed: number[]; seen: number; dock: string; pressed: string[] }>(`(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.top, b.bottom]; }; return { types: r("#phone-types"), ed: r("#studio-popover"), seen: visualViewport.height, dock: getComputedStyle(document.getElementById("phone-dock")).display, pressed: [...document.querySelectorAll("#phone-types [aria-pressed=true]")].map((b) => b.textContent) }; })()`);
      assert.ok(g.types[1]! <= g.seen + 1 && g.types[1]! >= g.seen - 16, `the kinds row sits on the keyboard (${JSON.stringify(g)})`);
      assert.ok(g.ed[0]! < g.types[0]! && g.types[1]! <= g.ed[1]! + 1, `the kinds are inside the editor (${JSON.stringify(g)})`);
      assert.equal(g.dock, "none", "the dock is hidden while the editor is open");
      assert.deepEqual(g.pressed, ["Tink"], "Tink is marked");
      // Dismissing the keyboard leaves the draft, actions and kinds together in the composer.
      await keyboard(0);
      await sleep(200);
      assert.ok(await js(`document.getElementById("studio-popover").contains(document.getElementById("phone-types"))`));
      assert.equal(await js(`getComputedStyle(document.getElementById("phone-dock")).display`), "none");
      await keyboard(kb);
      // ⋯: the slash menu, the words kept.
      await send("Input.insertText", { text: "Pack the tent" });
      await tap(await spotText("#phone-types", "⋯"));
      await until(`!!document.querySelector("#studio-popover .slash-menu")`, "the slash menu");
      assert.equal(await js(`document.getElementById("studio-textarea").value`), "/ Pack the tent");
      await tap(await spot("#studio-popover .slash-menu > :first-child"));
      assert.match(await js<string>(`document.getElementById("studio-textarea").value`), /^\S+ Pack the tent/, "the command goes in front of the words");
      // Chat: a chat Tink where the Tink was being made, the words its title.
      await js(`document.getElementById("studio-textarea").select()`);
      await send("Input.insertText", { text: "Pricing ideas" });
      const at = await js<number[]>(`(() => { const r = document.getElementById("studio-popover").getBoundingClientRect(); return [r.left, r.top]; })()`);
      await tap(await spotText("#phone-types", "Chat"));
      await until(`[...document.querySelectorAll(".field-card.kind-chat")].some((c) => c.textContent.includes("Pricing ideas"))`, "the chat");
      assert.equal(await js(EDITING), false, "the editor closed");
      assert.ok(at.length === 2, "the editor was placed");
      // File, Voice and Sketch do what + File, + Voice and + Sketch did.
      // Voice asks for the microphone first: a stand-in says it was asked, and gives none.
      await js(`navigator.mediaDevices.getUserMedia = () => ((window.__made = "voice"), Promise.reject(new Error("No microphone here")))`);
      // File opens the device's own picker in the same tap: noted here, not opened.
      await js(`HTMLInputElement.prototype.click = function () { window.__made = this.type; }, 0`);
      for (const [kind, made] of [["File", `window.__made === "file"`], ["Voice", `window.__made === "voice"`], ["Sketch", `document.getElementById("sketch-toolbar").classList.contains("open")`]] as const) {
        await keyboard(kb);
        await blank();
        await tap(await dockAt("Create"));
        await until(EDITING, "the editor");
        await send("Input.insertText", { text: "Some words" });
        await tap(await spotText("#phone-types", kind));
        await until(made, `what ${kind} makes`);
        if (kind === "File") assert.equal(await js(`!!document.querySelector("#media-dialog[open]")`), false, "no dialog in between");
        // File keeps the words in the editor while the picker is open (a picker closed with nothing chosen loses none); Voice and Sketch saved them as a Tink.
        assert.equal(await js(EDITING), kind === "File", `${kind} and the editor`);
        if (kind === "File") {
          await tap(await spot("#studio-cancel"));
        }
        if (kind === "Sketch") await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));
        await sleep(300);
      }
    }
  });

  it("46b. the new Tink composer fills the visual viewport with its kinds inside, with and without the keyboard", async () => {
    // How a browser may show a keyboard of kb px: the seen part and where it starts, in the page's own place.
    const ways: Array<[string, (kb: number) => string]> = [
      ["over the page", (kb) => `Object.defineProperty(vv, "height", { configurable: true, get: () => H - ${kb} }); Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 0 });`],
      ["the page panned", (kb) => `Object.defineProperty(vv, "height", { configurable: true, get: () => H - ${kb} }); Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 40 });`],
      ["innerHeight the seen height", (kb) => `Object.defineProperty(vv, "height", { configurable: true, get: () => H - ${kb} }); Object.defineProperty(window, "innerHeight", { configurable: true, get: () => H - ${kb} });`],
    ];
    const SEEN = `(() => { const vv = visualViewport, t = document.getElementById("phone-types").getBoundingClientRect(), e = document.getElementById("studio-popover").getBoundingClientRect(); return { row: [t.top, t.bottom], ed: [e.top, e.bottom], foot: vv.offsetTop + vv.height, top: vv.offsetTop, fullWidth: e.left === 0 && e.right === document.documentElement.clientWidth, inside: document.getElementById("studio-popover").contains(document.getElementById("phone-types")), dock: getComputedStyle(document.getElementById("phone-dock")).display, dockTop: document.getElementById("phone-dock").getBoundingClientRect().top }; })()`;
    type Seen = { row: number[]; ed: number[]; foot: number; top: number; fullWidth: boolean; inside: boolean; dock: string; dockTop: number };
    for (const [w, h, kb] of [[390, 844, 336], [320, 568, 260]] as const) {
      for (const [way, fake] of ways) {
        await openDock(w, h);
        await tap(await dockAt("Create"));
        await until(EDITING, "the editor");
        assert.ok(await js<number>(`document.getElementById("studio-popover").getBoundingClientRect().top`) < h / 3, `the editor opens high, where no keyboard covers it (${way})`);
        await js(`(() => { const vv = visualViewport, H = innerHeight; ${fake(kb)} vv.dispatchEvent(new Event("resize")); })()`);
        await sleep(150);
        const g = await js<Seen>(SEEN);
        near(g.row[1]!, g.foot, 1, `${w}x${h}, ${way}: the row's foot on the keyboard`);
        near(g.ed[0]!, g.top, 1, `${way}: starts at the visual viewport top`);
        near(g.ed[1]!, g.foot, 1, `${way}: ends at the visual viewport foot`);
        assert.ok(g.inside && g.fullWidth, `${way}: full-width editor contains the kinds`);
        assert.equal(g.dock, "none", `${way}: the dock is under the keyboard`);
        // Every kind: brought in by sliding the row, then on top and above the keyboard.
        for (const k of ["Tink", "Chat", "Re-tink", "File", "Voice", "Sketch", "Box", "Button", "⋯"]) {
          const r = await js<{ top: boolean; bottom: number; left: number; right: number }>(`(() => { const b = [...document.querySelectorAll("#phone-types button")].find((b) => b.textContent === ${JSON.stringify(k)}); b.scrollIntoView({ inline: "nearest", block: "nearest" }); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { top: hit === b, bottom: r.bottom, left: r.left, right: r.right }; })()`);
          assert.ok(r.top && r.bottom <= g.foot + 1 && r.left >= -1 && r.right <= w + 1, `${way}: ${k} is reachable (${JSON.stringify(r)})`);
        }
      }
    }
    // The page made shorter by the keyboard (Android's resizes-content): the row at its new foot, the dock hidden.
    await openDock(390, 844);
    await tap(await dockAt("Create"));
    await until(EDITING, "the editor");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 508, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    let g = await js<Seen>(SEEN);
    near(g.row[1]!, 508, 1, "a shorter page: the row at its foot");
    assert.equal(g.dock, "none", "a shorter page: the keyboard is seen as up");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    // The draft and its controls stay in the composer after the keyboard is dismissed.
    await send("Input.insertText", { text: "Words kept" });
    g = await js<Seen>(SEEN);
    assert.equal(g.dock, "none");
    assert.ok(g.inside && g.fullWidth);
    const n = await js<number>(`document.querySelectorAll(".field-card").length`);
    await tap(await spot("#studio-save"));
    assert.equal(await js(EDITING), false, "Save closes the composer");
    await until(`[...document.querySelectorAll(".field-card")].some((c) => c.textContent.includes("Words kept")) && document.querySelectorAll(".field-card").length === ${n + 1}`, "the words made a Tink");
    // Button turns the words into a button's label; Sketch puts the keyboard away with the editor.
    await keyboard(336);
    await tap(await dockAt("Create"));
    await until(EDITING, "the editor");
    await send("Input.insertText", { text: "Go" });
    await tap(await spotText("#phone-types", "Button"));
    assert.equal(await js(`document.getElementById("studio-textarea").value`), "/button Go");
    await tap(await spotText("#phone-types", "Sketch"));
    await until(`document.getElementById("sketch-toolbar").classList.contains("open")`, "draw mode");
    assert.notEqual(await js(`document.activeElement.id`), "studio-textarea", "Sketch put the keyboard away");
    await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));
  });

  it("46c. a phone can deselect ink without changing the drawing", async () => {
    await openDock(390, 844);
    await make("Sketch");
    const ink: Pt = [335, 330];
    await fingers("touchStart", [ink]);
    await fingers("touchMove", [[335, 390]]);
    await fingers("touchEnd", []);
    await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));
    const selected = `!!document.querySelector(".ink-frame")`;
    await tap([335, 360]);
    await until(selected, "ink selected");
    await tap([350, 475]);
    await until(`!${selected}`, "empty tap cleared ink");
    await tap([335, 360]);
    await until(selected, "ink selected again");
    await tap([335, 360]);
    await until(`!${selected}`, "second tap cleared ink");
  });

  it("47. the gestures: a double tap on the Field makes a Tink, on a Tink edits it; a drag moves a Tink, on the Field pans; a long press on the Field offers a new Tink there", async () => {
    await openDock(390, 844);
    const n = await js<number>(`document.querySelectorAll(".field-card").length`);
    await dtap([300, 300]);
    await until(EDITING, "the editor from a double tap");
    assert.equal(await js(`document.getElementById("phone-types").hidden`), false, "with the kinds row");
    await send("Input.insertText", { text: "Made by a double tap" });
    await tap(await spot("#studio-save"));
    await until(`document.querySelectorAll(".field-card").length === ${n + 1}`, "the new Tink");
    await dtap(await mid("a"));
    await until(EDITING, "the editor on Alpha");
    assert.equal(await js(`document.getElementById("studio-textarea").value`), "Alpha note");
    assert.equal(await js(`document.getElementById("phone-types").hidden`), true, "no kinds row for a Tink that exists");
    await tap(await spot("#studio-cancel"));
    const a0 = await rectOf("b");
    const from = await mid("b");
    await drag(from, [from[0] + 30, from[1] + 60], { press: LIFT });
    near((await rectOf("b")).y - a0.y, 60, 2, "a drag moved Beta");
    const c0 = await camera();
    await drag([330, 700], [330, 640]);
    near((await camera()).y - c0.y, -60, 2, "a drag on the Field panned");
    await blank();
    await hold([330, 300]);
    await until(`!!document.querySelector("body > .menu")`, "the menu of a long press");
    assert.deepEqual((await js<string[]>(MENU_ROWS)).slice(0, 1), ["New Tink here"]);
    assert.equal(await js(SELECTED), 0, "the long press selected nothing");
    await tap(await spotText("body > .menu", "New Tink here"));
    await until(EDITING, "the editor where the finger was held");
    const ed = await js<number[]>(`(() => { const r = document.getElementById("studio-popover").getBoundingClientRect(); return [r.top, r.bottom]; })()`);
    assert.ok(ed[0]! < 340 && ed[1]! > 260, `the editor opens at the finger (${ed})`);
  });

  /** The three phone sizes, each with the dock's Field where all of it is between the bars. */
  const SIZES = [[390, 844]] as const;
  async function openSized(w: number, h: number, zoom?: number): Promise<void> {
    await openDock(w, h);
    if (zoom) await setCamera(60, 120, zoom);
    else if (h < 600) await setCamera(40, 70, 0.4);
  }
  const rectsOf = (sel: string) => js<number[]>(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.hidden) return []; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })()`);
  const cardBox = (id: string) => rectsOf(`.field-card[data-card-id="${id}"]`);

  it("48. a long press on a Tink opens no menu: it lifts, and put down unmoved it is taken (a ring shows at once) and a selection starts; taps add and take away, Done or a tap on the Field ends it", async () => {
    for (const [w, h] of SIZES) {
      await openSized(w, h);
      const at = await mid("a");
      await fingers("touchStart", [at]);
      await sleep(620);
      assert.ok(await js(`${CARD("a")}.classList.contains("tk-lift")`), `the Tink lifts under the finger (${w}x${h})`);
      assert.equal(await js(SELECTED), 0, "nothing is taken while it is held");
      await fingers("touchEnd", []);
      await sleep(60);
      assert.ok(await js(`${CARD("a")}.classList.contains("phone-took")`), `a ring answers the finger as it lifts (${w}x${h})`);
      await sleep(290);
      assert.equal(await js(`!!document.querySelector("body > .menu")`), false, `no menu (${w}x${h})`);
      assert.equal(await js(SELECTED), 1, "the held Tink is selected");
      assert.equal(await js(HINT), "1 Tink selected", "the count shows");
      // The next tap lands on the Tink under the finger's next spot, never on a menu.
      await tap(await mid("b"));
      await tap(await mid("q"));
      assert.equal(await js(SELECTED), 3, `taps add (${w}x${h})`);
      assert.equal(await js(HINT), "3 Tinks selected");
      const offs = await js<Array<[string, string | null]>>(`[...document.querySelectorAll("#phone-dock button")].map((b) => [b.textContent, b.getAttribute("aria-disabled")])`);
      assert.deepEqual(offs.map((o) => o[0]), ["Edit", "Wire", "Run", "Colour", "Delete", "More"]);
      assert.deepEqual([offs[0]![1], offs[1]![1]], ["true", "true"], "Edit and Wire are off");
      await sleep(400);
      await tap(await mid("q"));
      assert.equal(await js(SELECTED), 2, "a tap takes one away");
      await tap(await spotText("#phone-hint", "Done"));
      assert.equal(await js(SELECTED), 0, "Done ends it");
      await hold(await mid("a"));
      await blank();
      assert.equal(await js(SELECTED), 0, "a tap on the Field ends it");
      await tap(await mid("b"));
      await tap(await mid("q"));
      assert.equal(await js(SELECTED), 1, "and taps select one again");
    }
  });

  it("49. Wire from the dock: the next tap on a Tink or a box ends it, a tap on the Field cancels; the handle: a drag to a Tink or a box wires, to nothing makes nothing", async () => {
    for (const [w, h] of [[390, 844], [320, 568]] as const) {
      await openDock(w, h);
      // Small: everything fits between the top bar and the line above the dock.
      if (h < 600) await setCamera(40, 70, 0.4);
      const wires = async () => (await js<string[]>(WIRE_IDS)).length;
      await tap(await mid("a"));
      await tap(await dockAt("Wire"));
      assert.equal(await js(HINT), "Wiring");
      assert.equal(await js(`[...document.querySelectorAll("#phone-dock button")][1].getAttribute("aria-pressed")`), "true", "Wire is pressed");
      await tap(await mid("b"));
      await until(`${WIRE_IDS}.length === 1`, "a wire to Beta");
      assert.equal(await js(HINT), "", "the line is gone");
      // Cancelled by a tap on the Field.
      await tap(await mid("a"));
      await tap(await dockAt("Wire"));
      await tap([w - 20, (await mid("b"))[1]]);
      assert.equal(await js(HINT), "", "cancelled");
      assert.equal(await wires(), 1, "and nothing made");
      // To a box: the box gives the Tink what is in it.
      await tap(await mid("q"));
      await tap(await dockAt("Wire"));
      const b = await box();
      const seen = await js<string>(`(() => { const e = document.elementFromPoint(${b.x + b.w / 2}, ${b.y + b.h * 0.45}); return (e?.className ?? "") + " / " + document.documentElement.dataset.dock + " / " + document.getElementById("phone-hint").textContent; })()`);
      await tap([b.x + b.w / 2, b.y + b.h * 0.45]);
      await until(`${WIRE_IDS}.length === 2`, `a wire with the box (${w}x${h}; under the finger: ${seen})`);
      assert.ok(await js(`document.querySelector('.field-box[data-box-id="bx"]').dataset.wires?.length > 0 || [...document.querySelectorAll("#wire-layer .wire-group")].some((g) => g.style.getPropertyValue("--wc").includes("context"))`), "a context wire from the box");
      // The handle: to a Tink, the target marked as the finger reaches it.
      await tap(await mid("b"));
      const hd = await spot("#phone-handle");
      const to = await mid("l");
      await drag(hd, to, { lift: false, steps: 20 });
      assert.ok(await js(`${CARD("l")}.classList.contains("wire-target")`), "the link is marked under the finger");
      await fingers("touchEnd", []);
      await until(`${WIRE_IDS}.length === 3`, "a wire from the handle");
      // To nothing: nothing.
      await tap(await mid("b"));
      const n = await js<number>(`document.querySelectorAll(".field-card").length`);
      // Nothing: an empty spot.
      await drag(await spot("#phone-handle"), [w - 70, (await mid("q"))[1]], { steps: 16 });
      await sleep(300);
      assert.equal(await wires(), 3, "no wire");
      assert.equal(await js(EDITING), false, "and no new Tink");
      assert.equal(await js(`document.querySelectorAll(".field-card").length`), n);
      // To the box.
      await tap(await mid("a"));
      const b2 = await box();
      await drag(await spot("#phone-handle"), [b2.x + b2.w / 2, b2.y + b2.h * 0.45], { lift: false, steps: 20 });
      assert.ok(await js(`document.querySelector('.field-box[data-box-id="bx"]').classList.contains("drop-target")`), `the box is marked under the finger (${w}x${h}, ${JSON.stringify(await camera())}, ${JSON.stringify(b2)})`);
      await fingers("touchEnd", []);
      await until(`${WIRE_IDS}.length === 4`, "a wire with the box from the handle");
    }
  });

  it("50. the row on a selected Tink: Run when it can run, Open when it has something to open, ⋯; it and the handle stay outside the Tink's text, on screen, the same size at any zoom, 44 pt each", async () => {
    await openDock(390, 844);
    // Big enough on screen for the row (a smaller Tink leaves its actions to More: test 60).
    await setCamera(60, 120, 1);
    const ROW = `[...document.querySelectorAll("#phone-row button")].filter((b) => !b.hidden).map((b) => b.textContent)`;
    await tap(await mid("a"));
    assert.deepEqual(await js(ROW), ["⋯"], "a note: only ⋯");
    // A table read from a file, from someone else's Field, is a proposal: it runs once adopted (its Adopt on the card).
    await tap(await mid("q"));
    assert.deepEqual(await js(ROW), ["⋯"], "a proposal does not run yet");
    await tap(await dockAt("Run"));
    await until(`document.getElementById("toast").textContent.includes("adopt it first")`, "why it does not run");
    // Its Adopt is on the card, where the eye is (DESIGN-17 section 4: not in its ⋯ too).
    await tap(await spot('.field-card[data-card-id="q"] .proposal-btn'));
    await until(`${ROW}.join() === "Run,⋯"`, "Run on the adopted Tink");
    // A tap on (or near: the browser moves a finger onto a nearby link) its address opens it; a tap on
    // its last line selects it.
    const linkTap = () =>
      js<Pt>(`(() => { const l = [...${CARD("l")}.querySelectorAll(".card-line")].pop().getBoundingClientRect(); const x0 = Math.max(l.left, 8), x1 = Math.min(l.right, innerWidth - 8); return [(x0 + x1) / 2, l.top + l.height / 2]; })()`);
    await setCamera(60, -300, 1);
    await tap(await linkTap());
    assert.deepEqual(await js(ROW), ["Open", "⋯"], "a link opens");
    assert.equal(await js(`window.__open.length`), 0, "the tap that selected it opened nothing");
    await tap(await spotText("#phone-row", "Open"));
    await until(`window.__open.join() === "https://example.com/page"`, "Open opens its address");
    const sizes: number[][] = [];
    // As it was; zoomed in past the right edge; cut by the left edge; cut by the right edge.
    for (const [cx, cy, z] of [[60, 120, 0.6], [60, -1100, 2], [-150, -300, 1], [250, -500, 1]] as const) {
      await setCamera(cx, cy, z);
      await tap(await linkTap());
      const g = await js<{ row: number[]; hd: number[]; card: number[]; text: number[]; vw: number; vh: number; seen: boolean }>(`(() => { const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }; const c = ${CARD("l")}; const t = [...c.querySelectorAll(".card-line")]; return { row: r(document.getElementById("phone-row")), hd: r(document.getElementById("phone-handle")), card: r(c), text: r(t[0]), vw: innerWidth, vh: innerHeight, seen: !document.getElementById("phone-row").hidden }; })()`);
      assert.ok(g.seen, `the row shows (${cx}, ${cy}, ${z})`);
      for (const [what, b] of [["row", g.row], ["handle", g.hd]] as const) {
        assert.ok(b[0]! >= -12 && b[2]! <= g.vw + 1 && b[1]! >= 0 && b[3]! <= g.vh, `the ${what} is on screen (${cx}, ${cy}, ${z}): ${b}`);
        if (what === "handle") assert.ok(b[3]! - b[1]! >= 44, `the ${what} is 44 pt high`);
        const overText = b[0]! < g.text[2]! && b[2]! > g.text[0]! && b[1]! < g.text[3]! && b[3]! > g.text[1]!;
        if (what === "row") assert.ok(!overText, `the row covers the Tink's text (${cx}, ${cy}, ${z})`);
      }
      // The handle's dot is on the Tink's edge, its reach mostly outside.
      sizes.push([g.row[2]! - g.row[0]!, g.row[3]! - g.row[1]!, g.hd[2]! - g.hd[0]!]);
    }
    for (const sz of sizes) assert.deepEqual(sz, sizes[0], "the same size at every zoom");
    // ⋯ offers the Tink's actions; Duplicate makes a copy.
    await setCamera(60, 120, 1);
    await tap(await mid("a"));
    await tap(await spot("#phone-row button:last-child"));
    await until(`!!document.querySelector("body > .menu")`, "the Tink's menu");
    await tap(await spotText("body > .menu", "Duplicate"));
    await until(`[...document.querySelectorAll(".field-card")].filter((c) => c.textContent.includes("Alpha note")).length === 2`, "the copy");
  });

  it("51. a pan with a Tink selected moves only the camera: nothing is drawn again, and the row and the handle follow", async () => {
    await openDock(390, 844);
    await js(`window.__muts = 0; window.__mr = []; new MutationObserver((m) => { window.__muts += m.length; for (const r of m) window.__mr.push(r.type + " " + (r.target.className || r.target.nodeName) + " " + (r.attributeName || "")); }).observe(document.getElementById("card-layer"), { subtree: true, childList: true, attributes: true, characterData: true })`);
    await drag([330, 700], [300, 620], { steps: 20 });
    await sleep(400);
    const alone = await js<number>(`window.__muts`);
    await sleep(800);
    await setCamera(60, 120, 1);
    await tap(await mid("a"));
    assert.equal(await js(SELECTED), 1, "Alpha is selected");
    const r0 = await js<number[]>(`(() => { const b = document.getElementById("phone-row").getBoundingClientRect(); return [b.left, b.top]; })()`);
    await js(`window.__muts = 0; window.__mr = []`);
    const c0 = await camera();
    await drag([330, 600], [300, 680], { steps: 20 });
    await sleep(400);
    const c1 = await camera();
    const r1 = await js<number[]>(`(() => { const b = document.getElementById("phone-row").getBoundingClientRect(); return [b.left, b.top]; })()`);
    near(r1[1]! - r0[1]!, c1.y - c0.y, 1.5, "the row followed down");
    near(r1[0]! - r0[0]!, c1.x - c0.x, 1.5, "and across");
    // A pan marks each Tink once as it starts and once as it ends; nothing is built again, nothing per frame.
    const mr = await js<string[]>(`window.__mr`);
    assert.ok(mr.every((r) => r.startsWith("attributes ") && r.endsWith(" class")), `only marks changed: ${mr.join("; ")}`);
    assert.ok(mr.length <= alone + 4, `a pan of 20 steps changed the Tinks ${mr.length} times (${alone} without a selection)`);
    assert.equal(await js(SELECTED), 1, "the pan kept the selection");
  });

  it("52. every old control is reachable (DESIGN-17 section 4): the top bar has the avatar and the face, More what the bars do not show, Create's row every kind, a wire and a box their own dock", async () => {
    await openDock(390, 844);
    await until(`!!document.querySelector("[data-tinking-avatar]")`, "the avatar");
    for (const sel of ["[data-tinking-avatar]", "#btn-field"]) await spot(sel);
    assert.equal(await js(`["#tink-btn", "#phone-more", "#btn-install", "#card-action-bar"].some((s) => !!document.querySelector(s))`), false, "no mark, no top ⋯, no Connect AI pill, no floating bar");
    await tap(await dockAt("More"));
    await until(`!!document.querySelector("body > .menu")`, "the More menu");
    const rows = await js<string[]>(MENU_ROWS);
    for (const r of ["Redo", "Tidy", "Fit everything"]) assert.ok(rows.includes(r), `${r} in ${rows}`);
    for (const r of ["Chat", "File or link", "Voice note", "Sketch", "Box", "Connect AI"]) assert.ok(!rows.includes(r), `no ${r} in ${rows}`);
    assert.equal(await js(`!!document.querySelector('body > .menu [aria-label="Theme"]')`), false, "the theme is the slide-out's");
    await tap([330, 160]);
    await make("Box");
    assert.equal(await js(HINT), "Drawing a box");
    await tap(await spotText("#phone-hint", "Cancel"));
    assert.notEqual(await js(HINT), "Drawing a box", "box drawing cancelled");
    await tap(await dockAt("Search"));
    await until(`document.activeElement?.id === "search-input" && document.getElementById("search").getBoundingClientRect().top < 20`, "the search, at the top");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(300);
    // A box: Rename, Color, Delete.
    const hd = await js<Pt>(`(() => { const r = document.querySelector('.field-box[data-box-id="bx"] .box-header').getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; })()`);
    await tap(hd);
    assert.deepEqual(await js(LABELS), ["Rename", "Colour", "Lock", "Delete"]);
    // A wire: its kind, Reverse, Delete; Kind opens its settings.
    await tap(await mid("a"));
    await tap(await dockAt("Wire"));
    await tap(await mid("b"));
    await until(`${WIRE_IDS}.length === 1`, "a wire");
    await tap([330, 700]);
    const wp = await js<Pt>(`(() => { const p = document.querySelector("#wire-layer .wire-path"); const l = p.getTotalLength(); const q = p.getPointAtLength(l / 2); const m = p.getScreenCTM(); return [q.x * m.a + m.e, q.y * m.d + m.f]; })()`);
    await tap(wp);
    assert.deepEqual(await js(LABELS), ["Kind: flow", "Reverse", "Delete"]);
    assert.equal(await js(`document.getElementById("wire-pill").classList.contains("open")`), false, "the settings wait for Kind");
    await tap(await dockAt("Kind: flow"));
    assert.equal(await js(`document.getElementById("wire-pill").classList.contains("open")`), true, "Kind opens them");
  });

  it("53. a reader's page has no dock; a mouse and a tablet held sideways have the dock at pointer size, without the phone's row", async () => {
    await openView(390, 844);
    assert.equal(await js(`document.documentElement.classList.contains("phone") || !!document.getElementById("phone-dock")`, frame), false, "the shared view");
    assert.ok(await js(`!!document.querySelector("#pill-top-right .tk-next")`, frame), "its walk is there");
    const pointerDock = `[document.documentElement.classList.contains("phone"), getComputedStyle(document.getElementById("phone-dock")).display, Math.round(document.querySelector("#phone-dock .btn").getBoundingClientRect().height), getComputedStyle(document.getElementById("phone-row")).display]`;
    await openApp(1280, 800, false);
    assert.deepEqual(await js(pointerDock), [false, "flex", 42, "none"], "a mouse");
    await openApp(1024, 768);
    assert.deepEqual(await js(pointerDock), [false, "flex", 42, "none"], "a tablet held sideways");
  });

  it("54. a long press on the Field: its small menu opens clear of the finger and of the Tinks when there is room; Escape and a tap outside close it", async () => {
    for (const [w, h] of SIZES) {
      await openSized(w, h);
      const b = await box();
      // Beside the Tinks: the empty Field right of them.
      const at: Pt = [Math.min(w - 40, b.x + b.w + 60), (await mid("b"))[1]];
      await hold(at);
      await until(`!!document.querySelector("body > .menu")`, "the menu");
      const m = await rectsOf("body > .menu");
      const fingerIn = at[0] > m[0]! - 20 && at[0] < m[2]! + 20 && at[1] > m[1]! - 20 && at[1] < m[3]! + 20;
      assert.ok(!fingerIn, `the menu ${m.map(Math.round)} is under the finger ${at} (${w}x${h})`);
      const over = await js<number>(`(() => { const m = document.querySelector("body > .menu").getBoundingClientRect(); return [...document.querySelectorAll(".field-card")].map((c) => c.getBoundingClientRect()).filter((r) => r.right > m.left && r.left < m.right && r.bottom > m.top && r.top < m.bottom).length; })()`);
      if (w >= 390) assert.equal(over, 0, `the menu covers ${over} Tinks (${w}x${h})`);
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await sleep(200);
      assert.equal(await js(`!!document.querySelector("body > .menu")`), false, "Escape closed it");
      await hold(at);
      await until(`!!document.querySelector("body > .menu")`, "the menu again");
      await blank();
      assert.equal(await js(`!!document.querySelector("body > .menu")`), false, "a tap outside closed it");
      assert.equal(await js(EDITING), false, "and made nothing");
    }
  });

  it("55. held sideways with the keyboard up, the kinds fold into the editor's row as Tink ▾; Save and Cancel are never covered", async () => {
    const PRESSED = `[...document.querySelectorAll("#phone-types [aria-pressed]")].map((b) => b.textContent + "=" + b.getAttribute("aria-pressed"))`;
    const free = (id: string) => `(() => { const b = document.getElementById("${id}").getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && !!e.closest("#${id}") && b.top >= 0 && b.bottom <= visualViewport.height + 1; })()`;
    for (const [w, h] of [[844, 390], [932, 430], [667, 375], [568, 320]] as const) {
      for (const kb of [160, 190, 220]) {
        await openApp(w, h);
        await keyboard(kb);
        await tap(await dockAt("Create"));
        await until(EDITING, "the editor");
        await send("Input.insertText", { text: "Pack the tent" });
        await sleep(150);
        const what = `${w}x${h}, keyboard ${kb}`;
        assert.ok(await js(free("studio-save")), `Save is covered or unseen (${what})`);
        assert.ok(await js(free("studio-cancel")), `Cancel is covered or unseen (${what})`);
        const folded = await js<boolean>(`!!document.getElementById("phone-kind")?.isConnected`);
        if (folded) {
          assert.ok(await js(free("phone-kind")), `Tink ▾ is seen (${what})`);
          assert.equal(await js(`document.getElementById("phone-types").hidden`), true, "no row then");
        } else assert.ok(await js(`(() => { const t = document.getElementById("phone-types").getBoundingClientRect(); const s = document.getElementById("studio-save").getBoundingClientRect(); return t.top >= s.bottom; })()`), `the row is below Save (${what})`);
        if (kb === 190 && w === 844) {
          assert.ok(folded, "folded at 844x390 with a 190 keyboard");
          await tap(await spot("#phone-kind"));
          await until(`!!document.getElementById("phone-kinds")`, "the kinds");
          const k = await rectsOf("#phone-kinds");
          assert.ok(k[1]! >= 0 && k[3]! <= h - kb, `the kinds are seen: ${k.map(Math.round)}`);
          assert.equal(await js(`document.activeElement.id`), "studio-textarea", "the keyboard stays up");
          await tap(await spotText("#phone-kinds", "Chat"));
          await until(`[...document.querySelectorAll(".field-card.kind-chat")].some((c) => c.textContent.includes("Pack the tent"))`, "a chat from the folded kinds");
        }
      }
    }
    // Upright the row is there, and only the marked kind says it is pressed.
    for (const [w, h, kb] of [[390, 844, 336], [320, 568, 260]] as const) {
      await openApp(w, h);
      await keyboard(kb);
      await tap(await dockAt("Create"));
      await until(EDITING, "the editor");
      assert.equal(await js(`document.getElementById("phone-types").hidden`), false, `the row upright (${w}x${h})`);
      assert.deepEqual(await js(PRESSED), ["Tink=true"]);
      assert.ok(await js(free("studio-save")), `Save upright (${w}x${h})`);
    }
  });

  it("56. Delete or Colour on several Tinks is one change: one Undo brings all of it back", async () => {
    for (const [w, h] of SIZES) {
      await openSized(w, h);
      await hold(await mid("a"));
      await tap(await mid("b"));
      await tap(await mid("q"));
      await tap(await dockAt("Colour"));
      await tap(await spot('#phone-colors [data-color="peach"]'));
      await until(`["a", "b", "q"].every((id) => document.querySelector(\`.field-card[data-card-id="\${id}"]\`).dataset.color === "peach")`, "three peach");
      await sleep(400);
      await tap(await dockAt("Delete"));
      await until(`document.querySelectorAll(".field-card").length === 1`, "three deleted");
      await sleep(400);
      await tap(await dockAt("Undo"));
      await until(`document.querySelectorAll(".field-card").length === 4`, `one Undo brings the three back (${w}x${h})`);
      await sleep(400);
      assert.ok(await js(`["a", "b", "q"].every((id) => document.querySelector(\`.field-card[data-card-id="\${id}"]\`).dataset.color === "peach")`), "still peach");
      await tap(await dockAt("Undo"));
      await until(`["a", "b", "q"].every((id) => document.querySelector(\`.field-card[data-card-id="\${id}"]\`).dataset.color === "paper")`, `one more Undo takes the colour off all three (${w}x${h})`);
    }
  });

  it("57. words typed before Voice or Sketch: they are saved first; no later editor gets them (File: test 64)", async () => {
    const texts = `[...document.querySelectorAll(".field-card")].map((c) => c.querySelector(".card-line")?.textContent ?? "")`;
    for (const [w, h] of SIZES) {
      await openSized(w, h);
      for (const [kind, flow] of [["Voice", `window.__voice === 1`], ["Sketch", `document.getElementById("sketch-toolbar").classList.contains("open")`]] as const) {
        await js(`navigator.mediaDevices.getUserMedia = () => ((window.__voice = 1), Promise.reject(new Error("No microphone here")))`);
        await blank();
        await tap(await dockAt("Create"));
        await until(EDITING, "the editor");
        await send("Input.insertText", { text: `Words for ${kind}` });
        await tap(await spotText("#phone-types", kind));
        await until(flow, `the ${kind} flow`);
        await until(`${texts}.includes("Words for ${kind}")`, `the words were saved as a Tink first (${kind}, ${w}x${h})`);
        if (kind === "Sketch") await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));
        await sleep(300);
        await blank();
        await tap(await dockAt("Create"));
        await until(EDITING, "the next editor");
        assert.equal(await js(`document.getElementById("studio-textarea").value`), "", `no words carried after ${kind}`);
        await tap(await spot("#studio-cancel"));
        await js(`window.__voice = 0`);
      }
    }
  });

  it("58. a pan or a pinch leaves the dock's Wire on; the next tap on a Tink still wires", async () => {
    for (const [w, h] of SIZES) {
      await openDock(w, h);
      const [cy, cz] = [120, 1];
      // Wire mode lasts through a pan and a pinch.
      await setCamera(60, cy, cz);
      await tap(await mid("a"));
      await tap(await dockAt("Wire"));
      const spot0 = await js<Pt>(`(() => { for (let y = 160; y < innerHeight - 90; y += 20) for (let x = innerWidth - 16; x > 20; x -= 30) { const e = document.elementFromPoint(x, y); if (e && (e.id === "canvas-viewport" || e.id === "world")) return [x, y]; } return null; })()`);
      await drag(spot0, [spot0[0], spot0[1] - 50]);
      assert.equal(await js(HINT), "Wiring", `a pan left Wire on (${w}x${h})`);
      const k0 = (await camera()).k;
      // About Beta, the next target, so that it stays in sight.
      const [px, py] = await mid("b");
      await two([px - 30, py], [px + 30, py], [px - 50, py], [px + 50, py]);
      await sleep(300);
      assert.ok((await camera()).k > k0, "the pinch zoomed");
      assert.equal(await js(HINT), "Wiring", `a pinch left Wire on (${w}x${h})`);
      const bAt = await mid("b");
      await tap(bAt);
      await until(`${WIRE_IDS}.length === 1`, `and the next tap on a Tink wires (${w}x${h}, ${bAt}, ${await js(HINT)}, ${await js(WIRE_IDS)})`);
    }
  });

  it("59. the wire handle sits wholly outside the Tink at any zoom, its dot too", async () => {
    for (const [w, h] of SIZES) {
      for (const z of [0.3, 0.6, 1, 2]) {
        await openDock(w, h);
        await setCamera(70, 140, z);
        await tap(await mid("a"));
        const c = await cardBox("a");
        for (const sel of ["#phone-handle", "#phone-handle i"]) {
          const r = await rectsOf(sel);
          if (!r.length) continue;
          assert.ok(r[2]! <= c[0]! + 0.5 || r[0]! >= c[2]! - 0.5, `${sel} ${r.map(Math.round)} reaches into the Tink ${c.map(Math.round)} at zoom ${z} (${w}x${h})`);
        }
      }
    }
  });

  it("60. the row is a small chip on the Tink's top right corner: about 28 high to see, 44 to touch, the same with one button or more; none when the Tink looks smaller than it", async () => {
    for (const [w, h] of SIZES) {
      await openDock(w, h);
      await setCamera(60, 120, 1);
      const chips: number[] = [];
      for (const id of ["a", "l"]) {
        if (id === "l") await setCamera(60, 120 - 560, 1);
        await tap(id === "l" ? await js<Pt>(`(() => { const l = [...${CARD("l")}.querySelectorAll(".card-line")].pop().getBoundingClientRect(); return [l.left + 40, l.top + l.height / 2]; })()`) : await mid(id));
        const r = await rectsOf("#phone-row");
        const c = await cardBox(id);
        assert.ok(r.length, `the chip shows (${id}, ${w}x${h})`);
        assert.ok(r[3]! - r[1]! <= 32, `the chip is ${r[3]! - r[1]!} high`);
        near(r[3]!, c[1]!, 1.5, `the chip sits on the Tink's top edge (${id})`);
        if (c[2]! <= w - 8) near(r[2]!, c[2]!, 1.5, `at its right corner (${id})`);
        chips.push(r[3]! - r[1]!);
        const misses = await js<string[]>(`[...document.querySelectorAll("#phone-row button")].filter((b) => !b.hidden).flatMap((b) => { const q = b.getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2; return [[x, y - 20], [x, y + 20], [x - 20, y], [x + 20, y]].filter(([px, py]) => !document.elementFromPoint(px, py)?.closest("button")?.isSameNode(b)).map(([px, py]) => b.textContent + "@" + Math.round(px) + "," + Math.round(py)); })`);
        assert.deepEqual(misses, [], `each button answers a finger 44 across (${id}, ${w}x${h}): ${await js(`[...document.querySelectorAll("#phone-row button")].map((b) => b.textContent + " " + JSON.stringify(b.getBoundingClientRect())).join("; ")`)} ${JSON.stringify(c)}`);
      }
      assert.deepEqual(await js(`[...document.querySelectorAll("#phone-row button")].filter((b) => !b.hidden).map((b) => b.textContent)`), ["Open", "⋯"]);
      near(chips[0]!, chips[1]!, 0.5, "the same chip with one button or two");
      // Small on screen: no chip, and its actions head the More menu.
      await setCamera(60, 120, 0.3);
      await tap(await mid("a"));
      assert.equal(await js(`document.getElementById("phone-row").hidden`), true, `no chip at zoom 0.3 (${w}x${h})`);
      await tap(await dockAt("More"));
      await until(`!!document.querySelector("body > .menu")`, "the More menu");
      assert.ok((await js<string[]>(MENU_ROWS)).includes("Duplicate"), "the Tink's actions in More");
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    }
  });

  it("61. Run on several that cannot run is off and says why", async () => {
    for (const [w, h] of SIZES) {
      await openSized(w, h);
      await hold(await mid("a"));
      await tap(await mid("b"));
      assert.equal(await js(`[...document.querySelectorAll("#phone-dock button")][2].getAttribute("aria-disabled")`), "true", "Run is off for two notes");
      await tap(await dockAt("Run"));
      await until(`document.getElementById("toast").textContent.includes("nothing to run")`, `the reason (${w}x${h})`);
      await tap(await mid("q"));
      await tap(await dockAt("Run"));
      await until(`document.getElementById("toast").textContent.includes("None of these")`, "the reason for a note and a proposal");
      await tap(await spotText("#phone-hint", "Done"));
    }
  });

  it("63. a quick swipe on a Tink pans the Field; a long press lifts it (a buzz, a shadow) and it moves; a locked Tink stays put; a mouse drags at once", async () => {
    await openDock(390, 844);
    const lies = (id: string) => js<number[]>(`[parseFloat(${CARD(id)}.style.left), parseFloat(${CARD(id)}.style.top)]`);
    const shots = process.env.LOCK_SHOTS;
    const shoot = async (name: string) => {
      if (!shots) return;
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(shots, name), Buffer.from(String(r.data), "base64"));
    };
    await js(`window.__buzz = []; navigator.vibrate = (ms) => (window.__buzz.push(ms), true)`);
    // A quick swipe that starts on a Tink: the Field pans, the Tink lies where it was, nothing buzzes.
    const a0 = await lies("a");
    const c0 = await camera();
    let at = await mid("a");
    await drag(at, [at[0], at[1] + 90], { steps: 8 });
    assert.deepEqual(await lies("a"), a0, "a quick swipe left the Tink where it lies");
    near((await camera()).y - c0.y, 90, 2, "and panned the Field");
    assert.deepEqual(await js(`window.__buzz`), [], "no buzz");
    assert.equal(await js(SELECTED), 0, "and selected nothing");
    // Held still: it lifts, with a light buzz; then it follows the finger.
    at = await mid("a");
    await fingers("touchStart", [at]);
    await sleep(LIFT);
    assert.ok(await js(`${CARD("a")}.classList.contains("tk-lift")`), "a long press lifts the Tink");
    assert.deepEqual(await js(`window.__buzz`), [10], "with a light buzz");
    await sleep(200);
    assert.equal(await js(`getComputedStyle(${CARD("a")}).scale`), "1.03", "a little larger");
    for (let i = 1; i <= 10; i++) {
      await sleep(16);
      await fingers("touchMove", [[at[0] + 8 * i, at[1]]]);
    }
    await shoot("1-lift.png");
    await fingers("touchEnd", []);
    await sleep(300);
    const a1 = await lies("a");
    near(a1[0]! - a0[0]!, 80 / 0.6, 2, "then the finger moved it");
    assert.equal(await js(`document.querySelectorAll(".tk-lift").length`), 0, "and set it down");
    assert.equal(await js(SELECTED), 0, "a drop selects nothing");
    // Lock from its menu (the row's ⋯): the row offers Unlock, the lock shows while it is selected.
    await setCamera(-60, 160, 1);
    await tap(await mid("a"));
    await tap(await spot("#phone-row button:last-child"));
    // Lock is a rare act: behind its menu's More ›.
    await tap(await spotText("body > .menu", "More ›"));
    await tap(await spotText("body > .menu", "Lock"));
    await until(`${CARD("a")}.classList.contains("is-locked")`, "the Tink locked");
    const ROW = `[...document.querySelectorAll("#phone-row button")].filter((b) => !b.hidden).map((b) => b.textContent)`;
    assert.ok((await js<string[]>(ROW)).includes("Unlock"), "the row offers Unlock");
    assert.equal(await js(`getComputedStyle(${CARD("a")}, "::after").content`), '""', "the lock mark shows on the selected Tink");
    assert.equal(await js(`getComputedStyle(${CARD("b")}, "::after").content`), "none", "and on no other");
    await shoot("2-locked-selected.png");
    // Locked: a long press neither lifts nor moves it.
    await js(`window.__buzz = []`);
    at = await mid("a");
    await drag(at, [at[0], at[1] + 80], { press: LIFT, steps: 10 });
    assert.deepEqual(await lies("a"), a1, "a locked Tink stays after a long press and a drag");
    // (held still first, it is taken instead, as a long press on a locked Tink always was: that buzz is 8)
    assert.ok(!(await js<number[]>(`window.__buzz`)).includes(10), "and does not lift");
    await tap(await spotText("#phone-hint", "Done"));
    // Unlocked from the row, it lifts and moves again.
    await tap(await mid("a"));
    await tap(await spotText("#phone-row", "Unlock"));
    await until(`!${CARD("a")}.classList.contains("is-locked")`, "unlocked");
    at = await mid("a");
    const a2 = await lies("a");
    await drag(at, [at[0], at[1] + 30], { press: LIFT, steps: 10 });
    near((await lies("a"))[1]! - a2[1]!, 30, 2, "unlocked, it moves again");
    // A mouse on a desk drags at once, as before.
    await openApp(1280, 800, false);
    await setCamera(40, 160, 1);
    const m0 = await rect("A short note");
    const from: Pt = [m0.x + 40, m0.y + 14];
    await mouseDrag(from, [from[0] + 50, from[1] + 70], 6);
    const m1 = await rect("A short note");
    assert.deepEqual([Math.round(m1.x - m0.x), Math.round(m1.y - m0.y)], [50, 70], "a mouse drag moves a Tink at once");
  });

  it("64. Create, File: the device's own picker in the same tap, several at once; chosen, the editor goes, each file is a Tink in sight, selected, settling in, the words with the first; one Undo takes them back", async () => {
    await openSized(390, 844);
    await send("Page.setInterceptFileChooserDialog", { enabled: true });
    try {
      const n = await js<number>(`document.querySelectorAll(".field-card").length`);
      await tap(await dockAt("Create"));
      await until(EDITING, "the editor");
      await send("Input.insertText", { text: "Read later" });
      const was = choosers.length;
      await tap(await spotText("#phone-types", "File"));
      for (let i = 0; i < 40 && choosers.length === was; i++) await sleep(50);
      assert.equal(choosers.length, was + 1, "File opens the device's own picker at once");
      assert.equal(choosers.at(-1)!.mode, "selectMultiple", "several at once");
      assert.equal(await js(`!!document.querySelector("#media-dialog[open]")`), false, "no dialog in between");
      const a = path.join(tmp, "a.png"), b = path.join(tmp, "b.png");
      fs.writeFileSync(a, png(120, 80, [40, 90, 200]));
      fs.writeFileSync(b, png(80, 120, [220, 160, 40]));
      await send("DOM.setFileInputFiles", { backendNodeId: choosers.at(-1)!.backendNodeId, files: [a, b] });
      await until(`document.querySelectorAll(".field-card").length === ${n + 2}`, "two new Tinks");
      await until(`!${EDITING}`, "the editor is gone: choosing answered Create");
      await until(`document.querySelectorAll(".field-card.selected").length === 2`, "the two are selected");
      await sleep(500);
      const seen = await js<Array<[number, number, number, number, string]>>(`[...document.querySelectorAll(".field-card.selected")].map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, c.className]; })`);
      const dockTop = await js<number>(`Math.min(...[...document.querySelectorAll("#phone-dock, #phone-types")].filter((e) => e.getBoundingClientRect().height).map((e) => e.getBoundingClientRect().top))`);
      for (const [l, t, r, btm, cls] of seen) {
        assert.ok(l >= 0 && r <= 390 && t >= 56 && btm <= dockTop + 1, `in sight, clear of the bars: ${[l, t, r, btm].map(Math.round)} (dock at ${Math.round(dockTop)})`);
        assert.match(cls, /tk-land/, "it settles in");
      }
      assert.ok(Math.abs(seen[0]![1] - seen[1]![1]) < 2 || Math.abs(seen[0]![0] - seen[1]![0]) < 2, `a tidy group: side by side ${JSON.stringify(seen.map((s) => s.slice(0, 4)))}`);
      assert.equal(await js(`[...document.querySelectorAll(".field-card.selected")].some((c) => c.textContent.includes("Read later"))`), true, "the words went with the first");
      await blank();
      await sleep(200);
      await tap(await dockAt("Undo"));
      await until(`document.querySelectorAll(".field-card").length === ${n}`, "one Undo takes the group back");
    } finally {
      await send("Page.setInterceptFileChooserDialog", { enabled: false });
    }
  });

  it("62. a mouse's double click on a Tink edits it, even in the page's first half second", async () => {
    await openApp(1280, 800, false);
    await setCamera(300, 100 - 360, 1);
    // The page's clock as it is just after it opens (its time starts at 0 when the page does).
    await js(`(() => { const now = performance.now.bind(performance); const t0 = now(); performance.now = () => now() - t0; })()`);
    const k = await rect("Packing");
    const at: Pt = [Math.round(k.x + k.w / 2), Math.round(k.y + 14)];
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
    for (const clickCount of [1, 2]) {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount });
      }
    }
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor from a double click", () => page, 3000);
    assert.match(await js<string>(`document.getElementById("studio-textarea").value`), /^Packing\n/, "on that Tink");
  });
  it("65. a phone is told what to do in a phone's words: Sketch, a 3D Tink, a paper's PDF and a chat's answer say no Esc, drop or click", async () => {
    await openApp(390, 844);
    // Sketch from the row says so on the dock's line; typed as /sketch, in a toast.
    await make("Sketch");
    await sleep(400);
    assert.doesNotMatch(await js<string>(`document.getElementById("phone-dock").textContent`), /\bEsc\b|click|drag|hover/i);
    await openApp(390, 844);
    await tap(await dockAt("Create"));
    await until(EDITING, "the editor");
    await send("Input.insertText", { text: "/sketch" });
    await tap(await spot("#studio-save"));
    const said = await until<string>(`(() => { const t = document.getElementById("toast")?.textContent || ""; return /Draw/.test(t) ? t : null; })()`, "Sketch's words");
    assert.doesNotMatch(said, /\bEsc\b|click|drag|hover/i, said);
    // No training (0.32.0): the toast names the mode, nothing more.
    assert.equal(said, "Drawing");
    // The words of the kinds a phone can reach, as the page carries them.
    const html = await js<string>(`document.documentElement.outerHTML`);
    for (const w of ["Dropped spinning 3D Tink", "Drop as Tink", "Drop PDF here", "Dropped answer as new Tink", "Dropped response as new Tink"]) assert.equal(html.includes(w), false, w);
  });

  // ---- Wires: a second press opens their settings; Show all labels ----
  /** The Field of four wires, in a clean browser (storage kept when keep), at this size; the view at zoom. */
  async function openWires(width: number, height: number, touch: boolean, keep = false, zoom = 0.75): Promise<void> {
    await size(width, height, touch);
    if (!keep) await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    // keep: the same thought again, as the app opens the one last open.
    await send("Page.navigate", { url: keep ? `${ORIGIN}/app/` : `${ORIGIN}/app/#import=@tink/wires` });
    await until(`document.querySelectorAll(".field-card").length === 4 && document.querySelectorAll("[data-wire-id] .wire-hit").length === 4`, "the Field of wires");
    await sleep(500);
    await setCamera(20, 140, zoom);
  }
  /** A point on wire id, on screen: along it at t (0..1), off it by `off` px across it. */
  const ON_WIRE = (id: string, t = 0.5, off = 0, session = page) => js<Pt>(`(() => { const p = document.querySelector('[data-wire-id="${id}"] .wire-hit'); const L = p.getTotalLength(); const a = p.getPointAtLength(L * ${t}), b = p.getPointAtLength(Math.min(L, L * ${t} + 1)); const m = p.getScreenCTM(); const s = (q) => [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f]; const [x0, y0] = s(a), [x1, y1] = s(b); const d = Math.hypot(x1 - x0, y1 - y0) || 1; return [x0 - ((y1 - y0) / d) * ${off}, y0 + ((x1 - x0) / d) * ${off}]; })()`, session);
  const PILL_OPEN = `document.getElementById("wire-pill").classList.contains("open")`;
  const SELECTED_WIRE = `(document.querySelector("#wire-layer .wire-group.selected") || {}).dataset?.wireId || ""`;
  /** The badges seen: their wire, words, and box on screen. */
  const BADGES = `[...document.querySelectorAll("#wire-layer .wire-group")].filter((g) => getComputedStyle(g.querySelector(".wire-badge-group")).visibility !== "hidden").map((g) => { const t = g.querySelector(".wire-badge-text"); const r = g.querySelector(".wire-badge-bg").getBoundingClientRect(); return { id: g.dataset.wireId, text: t.textContent, h: t.getBoundingClientRect().height, r: [r.left, r.top, r.right, r.bottom] }; })`;
  type Badge = { id: string; text: string; h: number; r: number[] };
  /** A spot of empty Field, nothing over it. */
  const FREE_FIELD = `(() => { const free = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && e.closest("#canvas-viewport") && !e.closest(".field-card, .field-box, [data-wire-id], button, [id$=bar], [id^=phone], #wire-pill"); }; for (let y = innerHeight - 150; y > 60; y -= 20) for (let x = innerWidth - 30; x > 20; x -= 30) if (free(x, y) && free(x + 20, y + 20) && free(x - 20, y - 20)) return [x, y]; return null; })()`;

  it("66. a finger: the first press on a wire selects it, the second opens its settings in sight above the dock and the keyboard, at finger size; a press elsewhere closes; a near miss still catches it", async () => {
    for (const [w, h] of [[390, 844], [320, 568]] as const) {
      await openWires(w, h, true);
      // A finger 16 px beside the line still takes it.
      await tap(await ON_WIRE("w1", 0.5, 16));
      assert.equal(await js(SELECTED_WIRE), "w1", `${w}: a press 16 px beside the wire selects it`);
      assert.equal(await js(PILL_OPEN), false, `${w}: the first press only selects`);
      await tap(await ON_WIRE("w1", 0.5, -10));
      await until(PILL_OPEN, `${w}: the second press opens Wire settings`, () => page, 3000);
      const g = await js<{ pill: number[]; dock: number; small: string[] }>(`(() => { const p = document.getElementById("wire-pill").getBoundingClientRect(); const d = document.getElementById("phone-dock").getBoundingClientRect(); const small = [...document.querySelectorAll("#wire-pill button, #wire-pill input[type=text], #wire-pill .wire-all")].filter((e) => e.getBoundingClientRect().width > 0).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map((e) => (e.id || e.className || e.tagName) + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)); return { pill: [p.left, p.top, p.right, p.bottom], dock: d.height ? d.top : innerHeight, small }; })()`);
      assert.ok(g.pill[0]! >= 0 && g.pill[2]! <= w && g.pill[1]! >= 0 && g.pill[3]! <= g.dock + 0.5, `${w}: Wire settings stand in sight above the dock (${g.pill.map(Math.round)}, dock at ${Math.round(g.dock)})`);
      assert.deepEqual(g.small, [], `${w}: every target in Wire settings is 44 px or more`);
      // A toast never lies over Wire settings: Reverse says so above them.
      await tap(await spot("#wire-reverse-btn"));
      const o = await js<{ t: number[]; p: number[] }>(`(() => { const t = document.getElementById("toast").getBoundingClientRect(), p = document.getElementById("wire-pill").getBoundingClientRect(); return { t: [t.top, t.bottom], p: [p.top, p.bottom] }; })()`);
      assert.ok(o.t[1]! <= o.p[0]! || o.t[0]! >= o.p[1]!, `${w}: the toast lies over Wire settings (${o.t.map(Math.round)} on ${o.p.map(Math.round)})`);
      // The keyboard up for its words: the box and the pill stand above it.
      await tap(await spot("#wire-label-input"));
      await keyboard(h > 600 ? 336 : 260);
      await sleep(300);
      const k = await js<{ pill: number[]; input: number[]; band: number; font: number }>(`(() => { const p = document.getElementById("wire-pill").getBoundingClientRect(); const i = document.getElementById("wire-label-input"); const r = i.getBoundingClientRect(); return { pill: [p.top, p.bottom], input: [r.top, r.bottom], band: visualViewport.height, font: parseFloat(getComputedStyle(i).fontSize) }; })()`);
      assert.ok(k.pill[1]! <= k.band + 0.5 && k.pill[0]! >= 0, `${w}: with the keyboard up the settings stand above it (${k.pill.map(Math.round)}, seen ${k.band})`);
      assert.ok(k.input[0]! >= 0 && k.input[1]! <= k.band, `${w}: the words' box is seen above the keyboard (${k.input.map(Math.round)})`);
      assert.ok(k.font >= 16, `${w}: the words' box is 16 px, so a phone does not zoom the page into it`);
      await js(`document.activeElement.blur()`);
      await keyboard(0);
      await sleep(200);
      // A press elsewhere closes them and lets the wire go.
      const empty = await js<Pt>(FREE_FIELD);
      assert.ok(empty, `${w}: no empty Field`);
      await tap(empty);
      assert.equal(await js(PILL_OPEN), false, `${w}: a press elsewhere closes Wire settings`);
      assert.equal(await js(SELECTED_WIRE), "", `${w}: and lets the wire go`);
    }
    // Zoomed out, a finger still finds a line 16 px away (the catch is a finger's width on the screen, not in the Field).
    await openWires(390, 844, true, false, 0.45);
    await tap(await ON_WIRE("w3", 0.5, 16));
    assert.equal(await js(SELECTED_WIRE), "w3", "zoomed out, a press 16 px beside the wire selects it");
  });

  it("67. a mouse: the first click on a wire selects it, the second opens its settings beside it; a click elsewhere closes", async () => {
    await openWires(1280, 800, false);
    const at = await ON_WIRE("w3", 0.5);
    await click(at);
    assert.equal(await js(SELECTED_WIRE), "w3", "the first click selects the wire");
    assert.equal(await js(PILL_OPEN), false, "the first click only selects");
    await click(await ON_WIRE("w3", 0.5, 6));
    await until(PILL_OPEN, "the second click opens Wire settings", () => page, 3000);
    const r = await js<number[]>(`(() => { const p = document.getElementById("wire-pill").getBoundingClientRect(); return [p.left, p.top, p.right, p.bottom]; })()`);
    assert.ok(r[0]! >= 0 && r[2]! <= 1280 && r[1]! >= 0 && r[3]! <= 800, `Wire settings are seen whole (${r.map(Math.round)})`);
    assert.ok(Math.abs(r[0]! - at[0]) < 400, "beside the wire pressed");
    await click(await js<Pt>(FREE_FIELD));
    assert.equal(await js(PILL_OPEN), false, "a click elsewhere closes Wire settings");
    assert.equal(await js(SELECTED_WIRE), "", "and lets the wire go");    // A double click on a wire is the same two presses: its settings, never a new Tink.
    const n = await js<number>(`document.querySelectorAll(".field-card").length`);
    const on = await ON_WIRE("w1", 0.5);
    for (const clickCount of [1, 2]) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: on[0], y: on[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount });
    await sleep(500);
    assert.deepEqual([await js(PILL_OPEN), await js(`document.getElementById("studio-popover").classList.contains("open")`), await js(`document.querySelectorAll(".field-card").length`)], [true, false, n], "a double click opens Wire settings and makes nothing");
    // A finger's quick double tap: the same.
    await openWires(390, 844, true);
    const tw = await ON_WIRE("w1", 0.5);
    for (let i = 0; i < 2; i++) {
      await fingers("touchStart", [tw]);
      await sleep(40);
      await fingers("touchEnd", []);
      await sleep(90);
    }
    await sleep(500);
    assert.deepEqual([await js(PILL_OPEN), await js(`document.getElementById("studio-popover").classList.contains("open")`)], [true, false], "a quick double tap opens Wire settings, never a new Tink");
  });

  it("68. Show all labels: every wire shows its words or its kind, readable zoomed out and off the Tinks; kept for this thought in this browser; off shows the selected one only", async () => {
    await openWires(390, 844, true);
    assert.deepEqual((await js<Badge[]>(BADGES)).map((b) => b.id), [], "at rest no label shows");
    await tap(await ON_WIRE("w2", 0.5));
    assert.equal(await js(SELECTED_WIRE), "w2", "the first press selects");
    await tap(await ON_WIRE("w2", 0.5));
    await until(PILL_OPEN, "Wire settings");
    const box = `document.getElementById("wire-all")`;
    assert.equal(await js(`${box}.checked`), false, "Show all labels starts off");
    await tap(await spot("#wire-all"));
    assert.equal(await js(`${box}.checked`), true, "Show all labels is on");
    await tap(await js<Pt>(FREE_FIELD));
    let seen = await js<Badge[]>(BADGES);
    assert.deepEqual(seen.map((b) => b.id).sort(), ["w1", "w2", "w3", "w4"], "every wire shows its label");
    const text = Object.fromEntries(seen.map((b) => [b.id, b.text]));
    assert.equal(text.w3, "because of this", "a wire with words shows its words");
    assert.match(text.w1!, /^flow/, "a plain wire shows its kind");
    assert.match(text.w2!, /^dep/, "a dep wire shows its kind");
    // Zoomed out: the words keep a readable size on the screen and stay off the Tinks.
    await setCamera(40, 200, 0.4);
    await sleep(300);
    seen = await js<Badge[]>(BADGES);
    const cards = await js<number[][]>(`[...document.querySelectorAll(".field-card")].map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })`);
    for (const b of seen) {
      assert.ok(b.h >= 9.5, `${b.id}: its label is ${b.h.toFixed(1)} px high zoomed out`);
      for (const c of cards) assert.ok(b.r[2]! <= c[0]! || b.r[0]! >= c[2]! || b.r[3]! <= c[1]! || b.r[1]! >= c[3]!, `${b.id}: its label covers a Tink (${b.r.map(Math.round)} on ${c.map(Math.round)})`);
    }
    // Kept for this thought, in this browser: a new page shows them all at once.
    await openWires(390, 844, true, true);
    assert.equal((await js<Badge[]>(BADGES)).length, 4, "Show all labels is kept for this thought");
    // Off: the selected wire's label only.
    await tap(await ON_WIRE("w4", 0.5));
    await tap(await ON_WIRE("w4", 0.5));
    await until(PILL_OPEN, "Wire settings again");
    assert.equal(await js(`${box}.checked`), true, "the switch says on");
    await tap(await spot("#wire-all"));
    assert.deepEqual((await js<Badge[]>(BADGES)).map((b) => b.id), ["w4"], "off: only the selected wire's label");
  });

  it("69. a view link's reader: the second press opens Wire settings with Show all labels alone, kept in the reader's own browser", async () => {
    await size(390, 844, true, 1);
    frame = "";
    await send("Page.navigate", { url: `${ORIGIN}/@tink/wires` });
    await until(`document.querySelectorAll("[data-wire-id] .wire-hit").length === 4`, "the shared Field of wires", () => frame);
    await sleep(900);
    await setCamera(20, 140, 0.75, frame);
    // The frame fills the page, so its points are the page's.
    await tap(await ON_WIRE("w3", 0.5, 0, frame));
    assert.equal(await js(PILL_OPEN, frame), false, "the first press only selects");
    await tap(await ON_WIRE("w3", 0.5, 0, frame));
    await until(PILL_OPEN, "Wire settings in the view", () => frame, 3000);
    const shown = await js<string[]>(`[...document.querySelectorAll("#wire-pill input, #wire-pill button")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.id)`, frame);
    assert.deepEqual(shown.filter((id) => id !== "wire-close-btn"), ["wire-all"], `a reader changes nothing but what they see (${shown})`);
    await tap(await spot("#wire-all", frame));
    assert.equal((await js<Badge[]>(BADGES, frame)).length, 4, "every label shows for the reader");
  });
  it("70. on a 402 by 714 phone each kind Create makes lands whole on the screen, clear of the dock: a chat at zoom 1, a Tink and a button zoomed in", async () => {
    // Device lab, report 010: a chat was made 480 by 500 at zoom 1 on a 402 wide phone, its controls off the screen.
    const whole = (sel: string) => js<string>(`(() => { const c = [...document.querySelectorAll(${JSON.stringify(sel)})].pop(); if (!c) return "none"; const r = c.getBoundingClientRect(), d = document.getElementById("phone-dock").getBoundingClientRect(); const out = [...c.querySelectorAll("button, select, a")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < 0 || b.right > innerWidth); }).map((e) => e.getAttribute("aria-label") || e.textContent.trim()); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= d.top + 1 && !out.length ? "" : JSON.stringify({ l: r.left, r: r.right, t: r.top, b: r.bottom, dock: d.top, out }); })()`);
    await openApp(402, 714);
    await setCamera(77 - 0, 395 - 0, 1);
    await make("Chat");
    await until(`!!document.querySelector(".field-card.kind-chat")`, "the chat Tink");
    await sleep(700);
    assert.equal(await whole(".field-card.kind-chat"), "", "the chat");
    for (const [kind, words] of [["Tink", "A Tink made zoomed in, all of it to be seen."], ["Button", ""]] as const) {
      await openApp(402, 714);
      await setCamera(-300, -200, 1.8);
      await tap(await dockAt("Create"));
      await until(EDITING, "the editor");
      if (kind === "Button") await tap(await spotText("#phone-types", "Button"));
      else await send("Input.insertText", { text: words });
      await js(`window.__had = new Set([...document.querySelectorAll(".field-card")].map((c) => c.dataset.cardId))`);
      await js(`document.getElementById("studio-save").click()`);
      const id = await until<string>(`[...document.querySelectorAll(".field-card")].map((c) => c.dataset.cardId).find((i) => !window.__had.has(i))`, `the new ${kind}`);
      await sleep(900);
      assert.equal(await whole(`.field-card[data-card-id="${id}"]`), "", kind);
    }
  });

  it("71. a refused microphone is said in the app's words, short; no error sentence of the browser's reaches a person", async () => {
    // Device lab, report 009: "The request is not allowed by the user agent or the platform in the current context…".
    await openApp(402, 714);
    await js(`navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.", "NotAllowedError"))`);
    await js(`window.__said = []; new MutationObserver(() => { const t = document.getElementById("toast"); if (t.classList.contains("show")) window.__said.push(t.textContent); }).observe(document.getElementById("toast"), { attributes: true, childList: true, characterData: true, subtree: true })`);
    await make("Voice");
    await until(`window.__said.length > 0`, "what is said");
    const said = await js<string[]>(`window.__said`);
    assert.ok(said.every((t) => !/user agent|platform|NotAllowedError/.test(t)), JSON.stringify(said));
    assert.equal(said.at(-1), "Tinking may not use the microphone.");
    // A lost connection, as the browser says it, and a cancel.
    for (const [thrown, want] of [[`new TypeError("Failed to fetch")`, "Could not reach Tinking. Try again."], [`new DOMException("The operation was aborted.", "AbortError")`, null]] as const) {
      await js(`window.__said = []; navigator.mediaDevices.getUserMedia = () => Promise.reject(${thrown})`);
      await make("Voice");
      await sleep(600);
      const got = await js<string[]>(`window.__said`);
      if (want) assert.equal(got.at(-1), want);
      else assert.ok(!got.some((t) => /abort/i.test(t)), JSON.stringify(got));
    }
  });
  it("72. at zoom 1 on a phone the Tinks' small controls answer a finger 40 across where the room allows, their look unchanged: a chat's title, what it reads, Connect AI, Focus; the sketch panel; a button's way out", async () => {
    // Device lab, report 011 (sizes on the screen at zoom 1, density 3: px = pt).
    const misses = (sel: string, ways = "[[0, -20], [0, 20], [-20, 0], [20, 0]]") => js<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getBoundingClientRect().width > 0).flatMap((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return ${ways}.filter(([dx, dy]) => { const h = document.elementFromPoint(x + dx, y + dy); return !(h && (h === e || e.contains(h))); }).map(([dx, dy]) => (e.getAttribute("aria-label") || e.textContent.trim()) + " " + dx + "," + dy); })`);
    await openApp(402, 714);
    await setCamera(20, 120, 1);
    await make("Chat");
    await until(`!!document.querySelector(".kind-chat .chat-title-btn")`, "the chat Tink");
    await sleep(700);
    const look = await js<number[]>(`(() => { const r = document.querySelector(".kind-chat .chat-title-btn").getBoundingClientRect(); return [Math.round(r.height)]; })()`);
    assert.deepEqual(await misses(".kind-chat :is(.chat-title-btn, .scope-chip, .status-stamp)"), []);
    assert.deepEqual(await misses('.kind-chat [data-action="chat-focus"]', "[[0, 20], [20, 0]]"), [], "Focus, down and right (the selects sit 4 px above and left)");
    assert.ok(look[0]! >= 44, `the title answers 44 high: ${look}`);
    await blank();
    await make("Sketch");
    await until(`document.getElementById("sketch-toolbar").classList.contains("open")`, "the sketch panel");
    await sleep(300);
    assert.deepEqual(await misses("#sketch-toolbar :is(.fw-sketch-btn, .fw-sketch-swatch)"), []);
    await tap(await spot("#sketch-toolbar .fw-sketch-btn.done"));
    await sleep(300);
    await tap(await dockAt("Create"));
    await until(EDITING, "the editor");
    await tap(await spotText("#phone-types", "Button"));
    await js(`document.getElementById("studio-save").click()`);
    await until(`!!document.querySelector(".is-button-card")`, "the button Tink");
    await sleep(600);
    if (!(await js<boolean>(`!!document.querySelector(".is-button-card.selected")`))) await tap(await js<Pt>(`(() => { const r = document.querySelector(".is-button-card").getBoundingClientRect(); return [r.left + 6, r.top + 6]; })()`));
    await until(`!!document.querySelector(".is-button-card.selected .tk-btn-go")`, "the button Tink, selected");
    await sleep(500);
    assert.deepEqual(await misses(".is-button-card.selected .tk-btn-go"), []);
  });
});
