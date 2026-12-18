// Release 0.20.1's fixes, in a real (headless) browser: background pictures that stay put (Fill, Fit,
// Framed, Tiled), one Style sheet, a plain text box, a ✕ on search fields, Connect AI, the theme a shared
// view is given, the Back trail, and the version mark. A tiny server plays the site: the built page at
// /app/, a page holding a shared view at /@tink/<slug>, and the test's Fields at /api/f/tink/<slug>.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// R1_PORT moves the server (the browser's port is one above).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { VERSION } from "../src/constants.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.R1_PORT) || 7976;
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

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
/** A 160×100 PNG: its tiles are 160/dpr px. */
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
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([x % 256, y % 256, 120], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const PIC = png(160, 100);
const PIC_ID = `${createHash("sha256").update(PIC).digest("hex").slice(0, 10)}-bg.png`;

const note = (id: string, x: number, y: number, text: string, meta?: unknown) => ({ id, x, y, w: 240, h: 90, text, color: "paper", boxId: null, ...(meta ? { meta } : {}) });
const NOTES = [note("a", 0, 0, "Alpha note"), note("b", 300, 0, "Beta note", { textStyle: { preset: "neon", align: "center", size: 28 } }), note("c", 0, 160, "Gamma note")];
const FIELDS: Record<string, { cards: unknown[] } & Record<string, unknown>> = {
  notes: { published: 1, name: "notes", title: "Notes", cards: NOTES, boxes: [], wires: [] },
  bg: { published: 1, name: "bg", title: "Backdrop", backdrop: { color: "#334455", assetId: PIC_ID }, cards: NOTES, boxes: [], wires: [] },
};

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const p = new URL(req.url || "/", ORIGIN).pathname;
    if (p === "/app/" || p === "/app/sw.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p.endsWith(".js") ? "sw.js" : "index.html")));
      return;
    }
    // The service's page around a shared view: the theme goes into the frame's address.
    const page = /^\/@tink\/([a-z0-9-]+)$/.exec(p);
    if (page) {
      const theme = new URL(req.url || "/", ORIGIN).searchParams.get("theme");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<!DOCTYPE html><html><body style="margin:0"><iframe id="view" style="border:0;width:100vw;height:100vh" src="/app/#view=@tink/${page[1]}${theme ? `&theme=${theme}` : ""}"></iframe></body></html>`);
      return;
    }
    if (p === `/api/f/tink/bg/files/${PIC_ID}`) {
      res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*" });
      res.end(PIC);
      return;
    }
    const m = /^\/api\/f\/tink\/([a-z0-9-]+)$/.exec(p);
    if (m && FIELDS[m[1]!]) {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify({ field: FIELDS[m[1]!], by: "tink", listed: true, publishedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" }));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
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
async function click(at: Pt, shift = false): Promise<void> {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1, modifiers: shift ? 8 : 0 });
  }
  await sleep(250);
}
async function tap(at: Pt): Promise<void> {
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at[0], y: at[1] }] });
  await sleep(60);
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(300);
}
async function escape(): Promise<void> {
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(250);
}
/** The middle of the visible button with these words inside `within`, scrolled into view. */
async function spotText(within: string, text: string): Promise<Pt> {
  const r = await js<Pt | null>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0);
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
const camera = (x: number, y: number, zoom: number) => js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: ${x}, y: ${y}, zoom: ${zoom} } }))`).then(() => sleep(250));
const SIZES = [[1280, 800, false], [390, 844, true], [320, 640, true]] as const;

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
  if (theme) await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinking:theme",${JSON.stringify(theme)})}catch(e){}` });
}
async function openApp(width: number, height: number, slug = "notes", { phone = false, theme = "dark" } = {}): Promise<void> {
  await newPage(width, height, phone, theme);
  await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/${slug}` });
  await until(`document.querySelectorAll(".field-card").length === ${FIELDS[slug]!.cards.length}`, `the ${slug} Field`);
  await sleep(500);
}

describe("0.20.1's fixes, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-r1-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    const busy = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then(() => true, () => false);
    assert.equal(busy, false, `port ${CDP_PORT} is taken by another browser: set R1_PORT`);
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

  it("1. a background picture never moves or scales with the camera; Fill, Fit, Framed and Tiled show as named", async () => {
    for (const [w, h, phone] of [SIZES[0], SIZES[1]]) {
      await openApp(w, h, "bg", { phone });
      const WANT = { cover: ["cover", "no-repeat"], contain: ["contain", "no-repeat"], framed: ["cover", "no-repeat"], tiled: [`${160 / (phone ? 2 : 1)}px ${100 / (phone ? 2 : 1)}px`, "repeat"] } as const;
      for (const [fit, label] of [["cover", "Fill"], ["contain", "Fit"], ["framed", "Framed"], ["tiled", "Tiled"]] as const) {
        // Through the thought's menu, as a person does: Background › (DESIGN-17 section 4, a sheet of its own).
        await click(await spot("#btn-field"));
        await click(await spotText("body > .menu", "Background"));
        await click(await spotText(".menu-backdrop", label));
        assert.equal(await js(`document.querySelector('.menu-backdrop [aria-pressed="true"]:is(.seg-btn)').textContent`), label, `${label} is pressed`);
        await escape();
        await until(`document.getElementById("canvas-viewport").dataset.fit === ${JSON.stringify(fit)}`, `${label} applied`);
        if (fit === "tiled") await until(`getComputedStyle(document.getElementById("canvas-viewport")).backgroundSize !== "auto"`, "the tile size");
        const seen = new Set<string>();
        for (const z of [0.1, 0.3, 1, 2.5, 4]) {
          await camera(120 * z, -40 * z, z);
          seen.add(await js<string>(`(() => { const v = document.getElementById("canvas-viewport"), s = getComputedStyle(v), b = getComputedStyle(v, "::before"); return JSON.stringify([s.backgroundImage.slice(0, 12), s.backgroundSize, s.backgroundPosition, s.backgroundRepeat, b.backgroundImage.slice(0, 12), b.inset, b.borderTopWidth]); })()`));
        }
        assert.equal(seen.size, 1, `${label}: the same at every zoom (${[...seen].join(" / ")})`);
        const [img, size, , repeat, before, inset, border] = JSON.parse([...seen][0]!) as string[];
        if (fit === "framed") {
          assert.equal(img, "none", "Framed: the picture is in its frame, not behind");
          assert.equal(before, 'url("blob:ht', "Framed: the picture fills the frame");
          assert.deepEqual([inset, border], ["24px", "1px"], "Framed: 24px in, a 1px frame");
        } else {
          assert.equal(img, 'url("blob:ht', `${label}: the picture is behind`);
          assert.deepEqual([size, repeat], WANT[fit], `${label} as named`);
        }
      }
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("2. one Style sheet from the editor, the selected Tink and its menu; nothing overflows; the text box is plain", async () => {
    assert.equal(await js(`!!document.querySelector("#act-typo, .studio-typo, #studio-look")`), false, "no typo bar, no Look");
    const OVER = `(() => { const bad = []; for (const root of [document.getElementById("studio-popover"), document.getElementById("style-sheet")]) { const R = root.getBoundingClientRect(); if (!R.width) continue; for (const el of root.querySelectorAll("*")) { const r = el.getBoundingClientRect(); if (!r.width) continue; const p = el.parentElement.getBoundingClientRect(); if (r.right > p.right + 0.5 || r.right > R.right + 0.5 || r.right > innerWidth) bad.push(el.className || el.tagName); } } return bad; })()`;
    const SHEET = `(() => { const s = document.getElementById("style-sheet"); return s.hidden ? null : s; })()`;
    for (const [w, h, phone] of SIZES) {
      await openApp(w, h, "notes", { phone, theme: "light" });
      const press = (p: Pt) => (phone ? tap(p) : click(p));
      if (phone) await camera(-260, 200, 1);
      // The editor of a Neon, centred, 28px Tink: plain words in its box.
      await press(await cardAt("b"));
      // A phone's dock has Edit; a desk's Tink, Enter (its bar holds the core acts).
      if (phone) await press(await spotText("#phone-dock", "Edit"));
      else for (const type of ["rawKeyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
      const ta = await js<string[]>(`(() => { const s = getComputedStyle(document.getElementById("studio-textarea")); return [s.fontFamily.split(",")[0], s.fontSize, s.textAlign, s.textShadow]; })()`);
      assert.deepEqual(ta, ["system-ui", phone ? "16px" : "15px", "left", "none"], `the text box is plain (${w})`);
      assert.deepEqual(await js(OVER), [], `nothing sticks out of the editor (${w})`);
      await press(await spot("#studio-style"));
      const fromEditor = await until<string>(`${SHEET} && document.getElementById("style-sheet").id`, "the sheet from the editor");
      assert.deepEqual(await js(`[...document.querySelectorAll("#style-sheet .ts-row")].map((r) => r.getAttribute("aria-label"))`), ["Colour", "Font", "Behind", "Ink", "Size", "Align"]);
      assert.deepEqual(await js(OVER), [], `nothing sticks out of the sheet (${w})`);
      const r = await js<number[]>(`(() => { const r = document.getElementById("style-sheet").getBoundingClientRect(); return [r.left, r.right, r.bottom, r.height, r.width]; })()`);
      if (phone) {
        assert.ok(r[3]! <= h * 0.6 + 1 && Math.round(r[2]!) === h, `a bottom sheet at most 60% high (${r})`);
        assert.equal(await js(`document.activeElement === document.getElementById("studio-textarea")`), false, "the keyboard goes down");
      } else assert.equal(Math.round(r[4]!), 320, "a 320px popover");
      // A change shows on the Tink while it is written.
      await press(await spotText("#style-sheet", "Marker"));
      await until(`document.querySelector('.field-card[data-card-id="b"]').className.includes("tsp-marker")`, "Marker on the Tink");
      await escape();
      assert.equal(await js(`document.activeElement.id`), "studio-textarea", "closing gives the text box the focus back");
      await press(await spot("#studio-cancel"));
      // The selection's Style, in the dock: the same element (DESIGN-17 section 4: the dock and the editor, one sheet).
      if (phone) await camera(40, 200, 1);
      await press(await cardAt("a"));
      await press(await spotText(phone ? "#phone-dock" : "#phone-row", "Style"));
      assert.equal(await until<string>(`${SHEET} && "style-sheet"`, "the sheet from the dock"), fromEditor);
      assert.deepEqual(await js(OVER), [], `nothing sticks out (${w}, dock)`);
      await press(await spot('#style-sheet [data-color="sky"]'));
      await until(`document.querySelector('.field-card[data-card-id="a"]').dataset.color === "sky"`, "the colour at once");
      assert.equal(await js(`document.querySelectorAll("#style-sheet").length`), 1, "one sheet");
      await escape();
      // No old floating bar; a desk's ⋯ on the Tink's bar holds no Style again (the bar has it).
      assert.equal(await js(`!!document.getElementById("card-action-bar")`), false, "no floating bar");
      if (!phone) {
        await click(await spotText("#phone-row", "⋯"));
        assert.equal(await js(`[...document.querySelectorAll("body > .menu button")].some((b) => b.textContent === "Style")`), false, "no Style in the bar's ⋯");
      }
      await escape();
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("3. search fields have a ✕: it shows with words, empties the field and keeps the focus; Escape clears, then closes", async () => {
    for (const [w, h, phone] of [SIZES[0], SIZES[1]]) {
      await openApp(w, h, "notes", { phone });
      const press = (p: Pt) => (phone ? tap(p) : click(p));
      // The search (a phone's is the dock's, DESIGN-17 section 4; a desk's an input in the top bar).
      await press(phone ? await spotText("#phone-dock", "Search") : await spot("#search-input"));
      await until(`document.activeElement?.id === "search-input" && document.getElementById("palette-list").getClientRects().length > 0`, "the search");
      assert.equal(await js(`document.querySelector("#search .srch-x").hidden`), true, "no ✕ while empty");
      await send("Input.insertText", { text: "alpha" });
      await until(`!document.querySelector("#search .srch-x").hidden`, "the ✕");
      const x = await js<number[]>(`(() => { const r = document.querySelector("#search .srch-x").getBoundingClientRect(); return [r.width, r.height]; })()`);
      assert.ok(x[0]! >= 44 && x[1]! >= 44, `a 44px target (${x})`);
      await press(await spot("#search .srch-x"));
      assert.deepEqual(await js(`[document.getElementById("search-input").value, document.activeElement.id]`), ["", "search-input"], "empty, the focus kept");
      await send("Input.insertText", { text: "be" });
      await escape();
      assert.deepEqual(await js(`[document.getElementById("palette-list").getClientRects().length > 0, document.getElementById("search-input").value]`), [true, ""], "Escape clears first");
      await escape();
      assert.equal(await js(`document.getElementById("palette-list").getClientRects().length`), 0, "then closes");
      if (phone) {
        // A phone's Cancel, beside the input, closes it too, at finger size; the top bar comes back.
        await press(await spotText("#phone-dock", "Search"));
        await until(`document.activeElement?.id === "search-input"`, "the search again");
        const c = await js<number[]>(`(() => { const r = document.querySelector("#search .srch-cancel").getBoundingClientRect(); return [r.width, r.height]; })()`);
        assert.ok(c[0]! >= 44 && c[1]! >= 44, `Cancel is a 44px target (${c})`);
        await press(await spot("#search .srch-cancel"));
        assert.deepEqual(await js(`[document.getElementById("search").getClientRects().length, document.getElementById("btn-field").getClientRects().length > 0]`), [0, true], "Cancel closes it; the bar is back");
      }
      // Re-tink a Tink here (Pull until R3): Create, then Re-tink (DESIGN-17 section 4: the Create row makes Tinks).
      await press(await spotText("#phone-dock", "Create"));
      await press(await spotText("#phone-types", "Re-tink"));
      await until(`!!document.querySelector("dialog[open] .srch input")`, "Pull");
      // Re-tink here opens as a wall of faces: on a touch screen the keyboard waits for a tap in its box.
      if (await js(`matchMedia("(pointer: coarse)").matches`)) await press(await spot("dialog[open] .srch input"));
      await send("Input.insertText", { text: "gam" });
      // The dialog stands in the middle: it moves as its results arrive.
      await until(`document.querySelector("dialog[open]").textContent.includes("Gamma note")`, "Pull's result");
      await sleep(400);
      await press(await spot("dialog[open] .srch-x"));
      assert.deepEqual(await js(`[document.querySelector("dialog[open] .srch input").value, document.activeElement === document.querySelector("dialog[open] .srch input")]`), ["", true], "Pull: empty, the focus kept");
      await escape();
      await escape();
      // The thought menu's filter is only there with many thoughts; it uses the same helper.
    }
  });

  it("4. Connect AI is the slide-out's row (DESIGN-17 section 4): not in the top bar, not in More; no Install label in the chrome", async () => {
    for (const [w, h, phone] of [[1280, 800, false], [390, 844, true], [320, 640, true]] as const) {
      await openApp(w, h, "notes", { phone });
      assert.equal(await js(`!!document.getElementById("btn-install")`), false, `no Connect AI pill (${w})`);
      await (phone ? tap : click)(await spotText("#phone-dock", "More"));
      const rows = await js<string[]>(`[...document.querySelectorAll("#pill-top-left button, #phone-dock button, body > .menu button")].map((b) => b.textContent)`);
      assert.deepEqual(rows.filter((t) => /Install|Connect AI/.test(t)), [], rows.join(", "));
      await escape();
    }
  });

  it("5. a shared view takes the theme its page gives it, before first paint; without one it keeps this browser's", async () => {
    for (const [theme, stored, want] of [["light", "dark", "light"], ["dark", "light", "dark"], ["system", "dark", "light"], ["", "light", "light"], ["", "", "dark"]] as const) {
      await newPage(1024, 700, false, stored);
      // Which reads of the thought start while the page is still arriving (the early one does).
      await send("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{window.__reads=[];const go=window.fetch;window.fetch=function(u){__reads.push(String(u)+" "+document.readyState);return go.apply(this,arguments)}})()` });
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
      // What the frame's page sets before any of its own scripts run.
      await send("Page.navigate", { url: `${ORIGIN}/@tink/notes${theme ? `?theme=${theme}` : ""}` });
      const F = `document.getElementById("view").contentDocument`;
      await until(`${F}?.querySelectorAll(".field-card").length === 3`, "the shared view");
      assert.equal(await js(`${F}.documentElement.dataset.theme`), want, `theme=${theme || "(none)"} with ${stored || "nothing"} kept`);
      assert.equal(await js(`${F}.defaultView.location.hash.startsWith("#view=@tink/notes")`), true);
      // The early read of the shared thought starts with a theme in the address too.
      assert.equal(await js(`document.getElementById("view").contentWindow.__reads.find((r) => r.startsWith("/api/f/tink/notes "))`), "/api/f/tink/notes loading", "the early read");
    }
  });

  it("6. the Back trail: each page adds itself once; coming back drops the last; broken storage is an empty trail", async () => {
    await newPage(1024, 700, false);
    const trail = () => js<Array<{ url: string }>>(`JSON.parse(sessionStorage.getItem("tinking:trail"))`);
    let U = "";
    const load = async (before: string | null) => {
      if (before === null) {
        // A fresh browser's empty thought by its name (the bare /app/ of a browser that keeps nothing goes to the Collective).
        await send("Page.navigate", { url: `${ORIGIN}/app/?field=main` });
        await until(`document.readyState === "complete" && !!document.getElementById("tinking-version")`, "the page");
        return;
      }
      await js(`sessionStorage.setItem("tinking:trail", ${JSON.stringify(before)})`);
      await send("Page.reload");
      await until(`document.readyState === "complete" && !!document.getElementById("tinking-version")`, "the page again");
    };
    await load(null);
    // The app settles on its first thought's address (/app/?field=…): that is the page from then on.
    U = await until<string>(`location.search.includes("field=") && location.pathname + location.search`, "the thought's address");
    await send("Page.navigate", { url: `${ORIGIN}${U}` });
    await until(`document.readyState === "complete" && !!document.getElementById("tinking-version")`, "the page");
    assert.deepEqual(await trail(), [{ url: U }], "a page that changes its own address keeps one step");
    await load(JSON.stringify([{ url: "/?mode=mine" }, { url: U }]));
    assert.deepEqual(await trail(), [{ url: "/?mode=mine" }, { url: U }], "already last: unchanged");
    await load(JSON.stringify([{ url: "/" }, { url: U }, { url: "/@tink" }]));
    assert.deepEqual(await trail(), [{ url: "/" }, { url: U }], "a Back drops the last");
    // Entered again by a link from a hub (the Desk): the thought moves to the end, so its Back is the Desk; the Desk's
    // own Back no longer matches its browser history (j), so it goes by the trail. Same rule as the service's pages.
    await js(`sessionStorage.setItem("tinking:trail", ${JSON.stringify(JSON.stringify([{ url: "/@tink" }, { url: U }, { url: "/desk" }]))}); window.__old = 1; location.assign(location.href)`);
    await until(`!window.__old && document.readyState === "complete" && !!document.getElementById("tinking-version")`, "the thought by a link");
    assert.equal(await js(`performance.getEntriesByType("navigation")[0].type`), "navigate");
    assert.deepEqual(await trail(), [{ url: "/@tink" }, { url: "/desk", j: 1 }, { url: U }], "a link from a hub: the hub is the step before");
    await load(JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ url: `/@p${i}` }))));
    const long = await trail();
    assert.equal(long.length, 30, "at most 30");
    assert.deepEqual(long[29], { url: U });
    await load("{not json");
    assert.deepEqual(await trail(), [{ url: U }], "broken storage");
  });

  it("7. the version mark: v + VERSION, inside the screen, under no control and over none", async () => {
    for (const [w, h, phone] of SIZES) {
      for (const theme of ["dark", "light"]) {
        await openApp(w, h, "notes", { phone, theme });
        if (phone) await camera(40, 200, 1);
        for (const step of ["nothing selected", "a Tink selected"]) {
          if (step !== "nothing selected") await (phone ? tap : click)(await cardAt("a"));
          const m = await js<{ text: string; hidden: string; pe: string; box: number[]; hits: string[] }>(`(() => {
            const m = document.getElementById("tinking-version"), a = m.getBoundingClientRect(), s = getComputedStyle(m);
            const hits = [...document.querySelectorAll("button, a, input, .corner-pill, #phone-row, #toast")].filter((el) => { const b = el.getBoundingClientRect(); return b.width && s && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top; }).map((el) => el.id || el.className);
            return { text: m.textContent, hidden: m.getAttribute("aria-hidden"), pe: s.pointerEvents + " " + s.userSelect, box: [a.left, a.top, a.right, a.bottom], hits };
          })()`);
          assert.equal(m.text, `v${VERSION}`);
          assert.equal(m.hidden, "true");
          assert.equal(m.pe, "none none");
          assert.ok(m.box[0]! >= 0 && m.box[1]! >= 0 && m.box[2]! <= w && m.box[3]! <= h, `inside the screen (${m.box}, ${w}x${h})`);
          assert.deepEqual(m.hits, [], `touches no control (${w}x${h}, ${theme}, ${step})`);
        }
      }
    }
    // A shared view: the mark once, clear of its walk.
    await newPage(390, 844, true);
    await send("Page.navigate", { url: `${ORIGIN}/@tink/notes` });
    const F = `document.getElementById("view").contentDocument`;
    await until(`${F}?.querySelectorAll(".field-card").length === 3`, "the shared view");
    await sleep(600);
    const v = await js<{ n: number; hits: string[] }>(`(() => { const d = ${F}; const m = d.getElementById("tinking-version"), a = m.getBoundingClientRect(); return { n: d.querySelectorAll("#tinking-version").length + document.querySelectorAll("#tinking-version").length, hits: [...d.querySelectorAll("button, a, .corner-pill")].filter((el) => { const b = el.getBoundingClientRect(); return b.width && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top; }).map((el) => el.id || el.className) }; })()`);
    assert.deepEqual(v, { n: 1, hits: [] }, "once, and clear of the walk");
  });
});
