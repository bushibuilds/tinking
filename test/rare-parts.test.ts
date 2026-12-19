// The app's page (dist/canvas.html) keeps what few people use out of the page: dist/rare.js, asked for from the page's own
// server the first time one of its parts is needed (or a hand is on its way to the control that opens one). Each part
// here is used from a cold start in a real (headless) browser, on the local app (`tinking web`): nothing is asked for at
// load that was not before, the part comes once, from the page's own server (so it works with no internet, as the
// local app does), and what it draws looks and acts as it did inside the page.
// Needs a Chromium-family browser (TINKING_TEST_BROWSER); skipped without one.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { deflateRawSync } from "node:zlib";
import { startWebServer, type WebServerHandle } from "../src/mcp/web.js";
import { FieldStore, storeAssetBuffer } from "../src/engine/index.js";
import { needBrowser } from "./support/loud-skip.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const PROXY_PORT = Number(process.env.RARE_PORT) || 7471;
const APP_PORT = PROXY_PORT + 1;
const CDP_PORT = PROXY_PORT + 2;

const browserPath = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Every path the page asked its server for, in order. */
const served: string[] = [];
const rareLoads = (from: number) => served.slice(from).filter((p) => p === "/rare.js").length;

/** A .docx as small as can be: one deflated word/document.xml. */
function docx(xml: string): Buffer {
  const name = Buffer.from("word/document.xml"), raw = Buffer.from(xml), comp = deflateRawSync(raw);
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
  lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const cdStart = lh.length + name.length + comp.length, cdLen = cd.length + name.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cdLen, 12); end.writeUInt32LE(cdStart, 16);
  return Buffer.concat([lh, name, comp, cd, name, end]);
}

// ---- A small CDP client ----
let browser: ChildProcess | null = null;
let ws: WebSocket;
let msgId = 0;
const waiting = new Map<number, (v: Record<string, unknown>) => void>();
function cdp(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    waiting.set(++msgId, resolve);
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });
}
async function js<T = unknown>(expression: string): Promise<T> {
  const r = (await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
    result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } };
  };
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "evaluate failed");
  return r.result?.value as T;
}
async function until<T>(expression: string, what: string, ms = 8000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await js<T>(expression);
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`Timed out waiting for ${what} (toast: ${await js<string>("document.getElementById('toast')?.textContent")})`);
    await sleep(40);
  }
}
/** The middle of the first element `sel` finds, in the window. */
async function spot(sel: string): Promise<{ x: number; y: number }> {
  const p = await until<{ x: number; y: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`, sel);
  return p!;
}
async function click(p: { x: number; y: number }, count = 1): Promise<void> {
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
  for (let i = 1; i <= count; i++) {
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: i });
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: i });
  }
}
async function key(k: string, code = k.length === 1 ? `Key${k.toUpperCase()}` : k, vk = k.length === 1 ? k.toUpperCase().charCodeAt(0) : k === "Escape" ? 27 : 0): Promise<void> {
  const base = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k.length === 1 ? { text: k } : {}) });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

/** The app opened afresh on `field`: a new page, every earlier part forgotten. Returns where its requests start. */
async function coldStart(field: string, ready: string): Promise<number> {
  await cdp("Page.navigate", { url: "about:blank" });
  await sleep(100);
  const at = served.length;
  await cdp("Page.navigate", { url: `http://127.0.0.1:${PROXY_PORT}/?field=${field}` });
  await until(ready, `the thought ${field}`);
  await sleep(600);
  return at;
}
const toast = () => js<string>("document.getElementById('toast')?.textContent ?? ''");

describe("The page's rare parts, from a cold start (browser)", { skip: browserPath ? false : "no Chromium-family browser found" }, () => {
  let app: WebServerHandle;
  let proxy: http.Server;
  let tmp: string;
  let store: FieldStore;
  let dataDir: string;
  const ids: Record<string, string> = {};

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-rare-"));
    dataDir = path.join(tmp, "data");
    process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
    app = await startWebServer({ dataDir, port: APP_PORT, cwd: tmp });
    store = new FieldStore(dataDir);
    ids.note = store.putCard("main", { text: "A plain note", x: 80, y: 80, author: "user" }).id;
    // An agent's own Tink waits to be adopted: its stamp says PROPOSAL.
    ids.ai = store.putCard("main", { text: "/ai Summarise what is here", x: 420, y: 80, author: "agent:claude" }).id;
    store.putCard("other", { text: "Another thought", x: 0, y: 0, author: "user" });
    const doc = storeAssetBuffer(dataDir, "notes.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      docx("<w:document><w:body><w:p><w:r><w:t>Hello from a Word document.</w:t></w:r></w:p></w:body></w:document>"));
    ids.doc = store.putCard("office", { text: `notes\n[[file:assets/${doc.assetId}]]`, x: 40, y: 40, author: "user", meta: { attachments: [doc] } as never }).id;
    proxy = http.createServer((req, res) => {
      served.push(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
      // The app's guard answers only its own name: speak to it as itself.
      const headers = { ...req.headers, host: `127.0.0.1:${APP_PORT}` };
      if (headers.origin) headers.origin = `http://127.0.0.1:${APP_PORT}`;
      const up = http.request({ host: "127.0.0.1", port: APP_PORT, method: req.method, path: req.url, headers }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      up.on("error", () => res.destroy());
      req.pipe(up);
    });
    await new Promise<void>((r) => proxy.listen(PROXY_PORT, "127.0.0.1", r));
    browser = spawn(browserPath!, [
      "--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(tmp, "profile")}`,
      "--window-size=1280,860", "--no-first-run", "--no-default-browser-check", "--disable-background-timer-throttling",
      "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "about:blank",
    ], { stdio: "ignore" });
    let tabs: Array<{ type: string; webSocketDebuggerUrl: string }> | null = null;
    for (let i = 0; i < 60 && !tabs; i++) {
      await sleep(250);
      tabs = await fetch(`http://127.0.0.1:${CDP_PORT}/json`).then((r) => r.json() as Promise<typeof tabs>).catch(() => null);
    }
    ws = new WebSocket(tabs!.find((t) => t.type === "page")!.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data)) as { id?: number; result?: Record<string, unknown>; error?: Record<string, unknown> };
      if (d.id && waiting.has(d.id)) {
        waiting.get(d.id)!(d.result ?? d.error ?? {});
        waiting.delete(d.id);
      }
    };
    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
  });

  after(async () => {
    try { ws?.close(); } catch { /* closed */ }
    if (browser && browser.exitCode === null) {
      browser.kill();
      await new Promise((r) => browser!.once("exit", r));
    }
    await new Promise<void>((r) => proxy?.close(() => r()));
    await app?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("asks for nothing more at load: the page, its door, its pictures; no rare part", async () => {
    const at = await coldStart("main", `document.querySelectorAll(".field-card").length === 2`);
    const load = served.slice(at);
    assert.equal(rareLoads(at), 0, `no /rare.js at load: ${load.join(" ")}`);
    // What the page asks for at load is its own page and its door to the engine (and the cloud's, which says no here).
    assert.deepEqual([...new Set(load)].filter((p) => !/^\/(api\/(sync|run|cloud|events?|stream)\b|$)/.test(p) && p !== "/favicon.ico"), [], `only the page and its doors: ${load.join(" ")}`);
    assert.equal(await js("typeof window.__tinkRare"), "undefined");
    // Resting the pointer on the board (no control of a rare part) asks for nothing.
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 600 });
    await sleep(300);
    assert.equal(rareLoads(at), 0);
  });

  it("the thought's menu: opened by its face, its rows as before, the part asked for once", async () => {
    const at = await coldStart("main", `document.querySelectorAll(".field-card").length === 2`);
    // A hand on its way to the face (a hover) asks for the part, before any press.
    const face = await spot("#btn-field");
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: face.x, y: face.y });
    for (let i = 0; i < 100 && !rareLoads(at); i++) await sleep(40);
    assert.equal(rareLoads(at), 1, "asked for on the hover");
    await until("typeof window.__tinkRare === 'object'", "the part, here before the press");
    await click(face);
    await until(`document.getElementById("btn-field").getAttribute("aria-expanded") === "true" && !!document.querySelector(".field-menu .menu-head")`, "the menu of the thought");
    const rows = await js<string[]>(`[...document.querySelectorAll(".field-menu > .menu-row, .field-menu .menu-list .menu-row")].map((b) => b.getAttribute("aria-label") || b.textContent)`);
    for (const r of ["Background", "Download", "New thought", "Duplicate", "Open a file…", "Delete this thought…"]) assert.ok(rows.includes(r), `${r} in ${rows.join(" | ")}`);
    await until(`document.querySelectorAll(".field-menu .tk-face-row").length === 3`, "every thought by its face");
    assert.equal(await js(`document.querySelector(".field-menu .menu-head-m").textContent`), "On this computer · 2 Tinks");
    // Its look is the page's: the menu's own rules are in the page (a 320px popover).
    assert.equal(await js(`document.querySelector(".field-menu").getBoundingClientRect().width`), 320);
    // Background ›, then back; Escape closes it and the face has the focus.
    await click(await spot(".field-menu .menu-sub"));
    await until(`!!document.querySelector(".field-menu .menu-backdrop .backdrop-swatch")`, "the Background sheet");
    await key("Escape");
    await until(`!document.querySelector(".field-menu") && document.activeElement?.id === "btn-field"`, "the menu closed");
    // Another thought, from the menu.
    await click(await spot("#btn-field"));
    await until(`document.querySelectorAll(".field-menu .tk-face-row").length === 3`, "the menu again");
    await click(await spot(`.field-menu .tk-face-row[aria-label^="Another thought"]`));
    await until(`document.querySelector("#btn-field span").textContent === "Another thought"`, "the other thought");
    assert.equal(rareLoads(at), 1, "the part came once");
  });

  it("Style: the sheet's rows from the part; a colour is put on the Tink", async () => {
    const at = await coldStart("main", `document.querySelectorAll(".field-card").length === 2`);
    await click(await spot(`[data-card-id="${ids.note}"]`), 2);
    await until(`!!document.querySelector("#studio-popover.open, #studio-popover[open], #studio-popover:not([hidden])") && document.activeElement?.id === "studio-textarea"`, "the editor");
    await click(await spot("#studio-style"));
    await until(`!document.getElementById("style-sheet").hidden && document.querySelectorAll("#style-sheet .ts-row").length >= 5`, "the Style sheet");
    const labels = await js<string[]>(`[...document.querySelectorAll("#style-sheet .ts-row")].map((r) => r.getAttribute("aria-label"))`);
    assert.deepEqual(labels, ["Colour", "Font", "Behind", "Ink", "Size", "Align"]);
    // Drawn with the page's rules: the sheet is a popover with its rows' buttons sized as before.
    assert.ok(await js<number>(`document.querySelector("#style-sheet .ts-btn").getBoundingClientRect().height`) > 20);
    await click(await spot(`#style-sheet .swatch[data-color="sky"]`));
    await until(`document.querySelector('#style-sheet .swatch[data-color="sky"]').getAttribute("aria-pressed") === "true"`, "the colour pressed");
    await key("Escape");
    await until(`document.getElementById("style-sheet").hidden`, "the sheet closed");
    assert.equal(rareLoads(at), 1);
  });

  it("Re-tink a Tink here (P): the wall of this computer's Tinks", async () => {
    const at = await coldStart("main", `document.querySelectorAll(".field-card").length === 2`);
    await click({ x: 900, y: 700 });
    await key("p");
    await until(`document.querySelector("dialog[open] .dialog-head span")?.textContent === "Re-tink a Tink here"`, "the wall");
    await until(`document.querySelectorAll("dialog[open] .tk-wall .menu-row").length >= 3`, "its Tinks");
    // The wall's rows wear the page's rules, as before (each face a column).
    assert.equal(await js(`getComputedStyle(document.querySelector("dialog[open] .tk-wall .tk-face")).flexDirection`), "column");
    await click(await spot(`dialog[open] .tk-wall .menu-row[aria-label^="Another thought"]`));
    await until(`!document.querySelector("dialog[open]") && document.querySelectorAll(".field-card").length === 3`, "the copy placed here");
    assert.equal(rareLoads(at), 1);
  });

  it("a running Tink's stamp and its chip: what it means, what it sees", async () => {
    const at = await coldStart("main", `!!document.querySelector('[data-card-id="${ids.ai}"] [data-stamp-card]')`);
    await click(await spot(`[data-card-id="${ids.ai}"] [data-stamp-card]`));
    await until(`!!document.querySelector(".pop p")?.textContent`, "the stamp's popover");
    await key("Escape");
    await sleep(150);
    await click(await spot(`[data-card-id="${ids.ai}"] [data-scope-card]`));
    await until(`document.querySelectorAll(".pop .pop-choices .seg-btn").length === 4`, "what it sees");
    assert.equal(await js(`document.querySelector(".pop .pop-choices [aria-pressed=true]")?.textContent`), "Nothing else");
    assert.equal(rareLoads(at), 1);
  });

  it("a voice note: recorded, its bars read, kept as a Tink", async () => {
    const at = await coldStart("main", `document.querySelectorAll(".field-card").length >= 2`);
    const before = await js<number>(`document.querySelectorAll(".field-card").length`);
    await click({ x: 900, y: 700 });
    // The dock's Create, then Voice.
    await js(`[...document.querySelectorAll("#phone-dock .btn")].find((b) => /Create/.test(b.textContent))?.click()`);
    await until(`[...document.querySelectorAll("#phone-types .btn")].some((b) => b.textContent === "Voice")`, "Create's kinds");
    await js(`[...document.querySelectorAll("#phone-types .btn")].find((b) => b.textContent === "Voice").click()`);
    await until(`/Recording|Stop/.test(document.getElementById("toast").textContent + (document.getElementById("phone-hint")?.textContent ?? ""))`, "recording");
    await sleep(900);
    await js(`[...document.querySelectorAll("#phone-hint .btn, #phone-dock .btn")].find((b) => /Stop/.test(b.textContent))?.click()`);
    await until(`/Voice note added/.test(document.getElementById("toast").textContent)`, "the voice note kept", 15000);
    await until(`document.querySelectorAll(".field-card").length === ${before + 1}`, "its Tink");
    assert.ok(await js<number>(`document.querySelectorAll(".fw-audio-card").length`) >= 1, "drawn as a voice note");
    assert.equal(rareLoads(at), 1);
    assert.match(await toast(), /Voice note added/);
  });

  it("an Office file's pages: read by the part, asked for beside the file only where there is one", async () => {
    const at = await coldStart("office", `!!document.querySelector('[data-card-id="${ids.doc}"]')`);
    await until(`/Hello from a Word document\\./.test(document.querySelector('[data-card-id="${ids.doc}"] .fw-office-page')?.textContent ?? "")`, "the page of the document");
    assert.equal(rareLoads(at), 1);
  });

  it("the part comes from the page's own server and names no other", async () => {
    const r = await fetch(`http://127.0.0.1:${APP_PORT}/rare.js`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") ?? "", /javascript/);
    const code = await r.text();
    assert.match(code, /__tinkRare/);
    for (const name of ["thoughtMenu", "drawStyle", "retinkWall", "pickThought", "stampPop", "sketchBar", "VoiceNoteRecorder", "extractOfficePagesFromZip"]) assert.ok(code.includes(name), `${name} in rare.js`);
    // Nothing in it names another origin: it works wherever the page does, with no internet.
    assert.doesNotMatch(code, /https?:\/\/(?!tinking\.app|www\.w3\.org)[a-z0-9.-]+\.[a-z]{2,}\//i);
  });
});
