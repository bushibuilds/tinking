// A mouse and a keyboard on a desk, in a real (headless) browser: the editor's top bar, its dock and More,
// the same design as a phone's at pointer size. Every click and key is a real one, sent through the
// browser's own input (Input.dispatchMouseEvent / dispatchKeyEvent). A tiny server plays the site: the
// built page at /app/ and the test's Fields at /api/f/tink/<slug>; the app opens one through #import=.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// AXE_PATH=<axe.min.js> adds the accessibility check. DESK_PORT moves the server (the browser's port is one above).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.DESK_PORT) || 7990;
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
const AXE = process.env.AXE_PATH || "";

const note = (id: string, x: number, y: number, text: string) => ({ id, x, y, w: 240, h: 90, text, color: "paper", boxId: null });
const FIELDS: Record<string, unknown> = {
  // Notes only: nothing here can run.
  notes: { published: 1, name: "notes", title: "Notes", cards: [note("a", 0, 0, "Alpha note"), note("b", 300, 0, "Beta note"), note("c", 0, 160, "Gamma note")], boxes: [], wires: [] },
  // A table: something can run.
  runs: { published: 1, name: "runs", title: "Runs", cards: [note("a", 0, 0, "Alpha note"), { id: "t", x: 300, y: 0, w: 260, h: 140, text: "/table\nitem,qty\napples,3", color: "paper", boxId: null }], boxes: [], wires: [] },
};

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const p = new URL(req.url || "/", ORIGIN).pathname;
    if (p === "/app/" || p === "/app/sw.js" || p === "/app/chrome.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p === "/app/" ? "index.html" : p.slice(5))));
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
const KEYS: Record<string, [string, number]> = { Tab: ["Tab", 9], Escape: ["Escape", 27], Enter: ["Enter", 13], ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39], n: ["KeyN", 78] };
async function key(k: string, shift = false): Promise<void> {
  const [code, vk] = KEYS[k]!;
  const text = k === "Enter" ? "\r" : k.length === 1 ? k : undefined;
  await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0, ...(text ? { text } : {}) });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers: shift ? 8 : 0 });
  await sleep(120);
}
/** The middle of the button with these words inside `within`, checked to be on top. */
async function spotText(within: string, text: string): Promise<Pt> {
  const r = await js<{ at: Pt; top: boolean } | null>(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(within)} + " button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const at = [b.left + b.width / 2, b.top + b.height / 2];
    const hit = document.elementFromPoint(at[0], at[1]);
    return { at, top: !!hit && (hit === el || el.contains(hit)) };
  })()`);
  assert.ok(r, `no "${text}" in ${within}`);
  assert.ok(r.top, `"${text}" in ${within} is covered or off screen`);
  return r.at;
}
const cardAt = (text: string) => js<Pt>(`(() => { const c = [...document.querySelectorAll(".field-card")].find((c) => c.textContent.includes(${JSON.stringify(text)})); const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 20]; })()`);
/** What a bar shows: the words of its buttons that are seen, in order, an off one marked. */
const shown = (sel: string) => js<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)} + " button")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.getAttribute("aria-label") === "More" ? "⋯" : b.hasAttribute("data-tinking-avatar") ? "avatar" : b.textContent.trim()) + (b.getAttribute("aria-disabled") === "true" ? " (off)" : ""))`);
const MENU = `[...document.querySelectorAll("body > .menu > *")].map((e) => e.classList.contains("menu-sep") ? "—" : e.classList.contains("more-stats") ? "stats" : e.getAttribute("aria-label") || e.textContent.trim())`;
const focused = () => js<string>(`(() => { const e = document.activeElement; const bar = e.closest("#pill-top-left, #phone-dock, #phone-types, #pill-bottom-right, #canvas-viewport"); return (bar ? bar.id : e.tagName) + ":" + (e.getAttribute("aria-label") === "More" ? "⋯" : e.hasAttribute("data-tinking-avatar") ? "avatar" : e.id === "search-input" ? "Search" : e.textContent.trim()); })()`);

async function openApp(width: number, height: number, slug = "notes", { phone = false, dark = false, theme = "" } = {}): Promise<void> {
  const old = pageTarget;
  const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
  pageTarget = targetId;
  page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
  await send("Page.enable");
  await send("Runtime.enable");
  if (old) await send("Target.closeTarget", { targetId: old }, "");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
  await send("Emulation.setTouchEmulationEnabled", { enabled: phone, maxTouchPoints: phone ? 5 : 1 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
  // A chosen theme is in place before the page's first script (nothing chosen is the dark void).
  if (theme) await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinking:theme",${JSON.stringify(theme)})}catch(e){}` });
  await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/${slug}` });
  const count = (FIELDS[slug] as { cards: unknown[] }).cards.length;
  await until(`document.querySelectorAll(".field-card").length === ${count}`, `the ${slug} Field`);
  await sleep(500);
}
const SIZES = [[1280, 800], [1024, 700]] as const;

describe("a mouse and a keyboard on a desk, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-desk-"));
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

  it("1. the top bar (DESIGN-17 section 4): the avatar, the thought's face ▾, then the Search input pushed right; each its own pill, 44 px", async () => {
    for (const [w, h] of SIZES) {
      await openApp(w, h);
      await until(`!!document.querySelector("[data-tinking-avatar]")`, "the avatar (chrome.ts)");
      assert.deepEqual(await shown("#pill-top-left"), ["avatar", "Alpha note▾"], `the top bar (${w}x${h})`);
      const g = await js<{ bar: number[]; heights: number[]; field: number; search: number; parts: string[][]; dock: string[] }>(`(() => {
        const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
        const bar = document.getElementById("pill-top-left"), dock = document.getElementById("phone-dock");
        const st = (e) => { const s = getComputedStyle(e); return [s.borderTopWidth, s.backgroundColor, s.backdropFilter]; };
        const bs = [...bar.querySelectorAll("button")].filter((b) => b.offsetWidth);
        return { bar: r(bar), heights: bs.map((b) => Math.round(b.getBoundingClientRect().height)), field: r(document.getElementById("btn-field"))[2], search: r(document.getElementById("search"))[0], parts: [document.getElementById("btn-field"), document.querySelector("#search .srch")].map(st), dock: st(dock) };
      })()`);
      assert.deepEqual([g.bar[0], g.bar[2]], [10, w - 10], "across the top");
      for (const hh of g.heights) assert.equal(hh, 44, "a top bar button is 44 px high");
      assert.ok(g.search - g.field > w / 3, "Search is pushed right");
      for (const p of g.parts) assert.deepEqual(p, g.dock, "each part of the top bar is the dock's pill");
      for (const gone of ["#btn-add-card", "#btn-add-chat", "#btn-add-media", "#btn-add-voice", "#btn-add-sketch", "#btn-add-box", "#btn-run", "#btn-undo", "#btn-redo", "#btn-tidy", "#btn-auto-toggle", "#btn-adopt-all", "#field-stats", "#tink-btn", "#btn-install", "#phone-more", "#card-action-bar"]) {
        assert.equal(await js(`!!document.querySelector(${JSON.stringify(gone)})`), false, `${gone} is gone`);
      }
      assert.equal(await js(`getComputedStyle(document.getElementById("pill-top-right")).display`), "none", "no second bar");
    }
  });

  it("2. the dock: Create, Undo, Redo, More (no Run where nothing can run); Create's kinds above it make one and open its editor; the dock stays put with one Tink selected", async () => {
    for (const [w, h] of SIZES) {
      await openApp(w, h);
      assert.deepEqual(await shown("#phone-dock"), ["Create", "Add file", "Undo", "Redo (off)", "More"], `the dock (${w}x${h})`);
      const d = await js<{ x: number; primary: boolean; heights: number[]; titles: string[] }>(`(() => { const d = document.getElementById("phone-dock"); const r = d.getBoundingClientRect(); const bs = [...d.querySelectorAll("button")].filter((b) => b.offsetWidth); return { x: Math.round(r.left + r.width / 2), primary: bs[0].classList.contains("primary"), heights: bs.map((b) => Math.round(b.getBoundingClientRect().height)), titles: bs.map((b) => b.title) }; })()`);
      assert.ok(Math.abs(d.x - w / 2) <= 1, "at the bottom centre");
      assert.ok(d.primary, "Create is the primary button");
      // The Collective's dock: its buttons are 42 px at a desk too.
      for (const hh of d.heights) assert.ok(hh >= 40 && hh <= 44, `a dock button is ${hh} px high`);
      assert.match(d.titles[0]!, /\(N for a Tink\)/, "Create says its key");
      assert.match(d.titles[2]!, /(⌘|Ctrl) Z/, "Undo says its key, Ctrl off a Mac");
      // Create: the kinds row; Tink makes one where the mouse last was and opens its editor.
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 140, y: h - 260 });
      await click(await spotText("#phone-dock", "Create"));
      assert.deepEqual(await shown("#phone-types"), ["Tink", "Chat", "Re-tink", "File", "Voice", "Video", "Browser", "Sketch", "Box", "Button", "⋯"], "Create's kinds");
      const row = await js<number[]>(`(() => { const t = document.getElementById("phone-types").getBoundingClientRect(), d = document.getElementById("phone-dock").getBoundingClientRect(); return [t.bottom, d.top]; })()`);
      assert.ok(row[0]! <= row[1]!, "the kinds stand above the dock");
      await click(await spotText("#phone-types", "Tink"));
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor of the new Tink");
      const ed = await js<number[]>(`(() => { const r = document.getElementById("studio-popover").getBoundingClientRect(); return [r.left, r.top]; })()`);
      assert.ok(ed[0]! < w / 2, `the editor opened where the mouse was (${ed})`);
      await send("Input.insertText", { text: "Made from the dock" });
      await click(await spotText("#studio-popover", "Save"));
      await until(`[...document.querySelectorAll(".field-card")].some((c) => c.textContent.includes("Made from the dock"))`, "the new Tink");
      // Box from the kinds: the line over the dock says what the next drag does, with Cancel.
      await click(await spotText("#phone-dock", "Create"));
      await click(await spotText("#phone-types", "Box"));
      assert.equal(await js(`document.querySelector("#phone-hint span").textContent`), "Drawing a box");
      await click(await spotText("#phone-hint", "Cancel"));
      assert.equal(await js(`document.getElementById("canvas-viewport").classList.contains("mode-box")`), false, "Cancel stops it");
      // One Tink: its acts are on its own bar (test 2c); the dock keeps the Field's. Two: what acts on several.
      await click(await cardAt("Alpha note"));
      assert.deepEqual(await shown("#phone-dock"), ["Create", "Add file", "Undo", "Redo (off)", "More"], "one Tink: the dock stays");
      await click(await cardAt("Beta note"), true);
      assert.deepEqual(await shown("#phone-dock"), ["Colour", "Delete", "More"], "two Tinks: no Run where none can run");
      assert.equal(await js(`document.getElementById("phone-row").hidden`), true, "no Tink's bar over two");
      await click(await spotText("#phone-dock", "Colour"));
      assert.equal(await js(`getComputedStyle(document.getElementById("phone-colors")).display`), "flex", "Colour opens the colours");
      await click([w - 30, h / 2]);
      assert.deepEqual(await shown("#phone-dock"), ["Create", "Add file", "Undo", "Redo (off)", "More"], "the dock is back");
    }
  });

  it("2b. Run is on where something can run; double click on the Field still makes a Tink where clicked", async () => {
    await openApp(1280, 800, "runs");
    assert.deepEqual((await shown("#phone-dock")).slice(0, 3), ["Create", "Add file", "Run"], "Run is there, on");
    // Never an off Run on a Tink's bar: where it can run, Run comes first (here the table waits to be adopted).
    await click(await cardAt("item,qty"));
    const t = await shown("#phone-row");
    assert.ok(!t.some((x) => x.endsWith("(off)")) && t.indexOf("Run") <= 0, `the table's bar: ${t}`);
    await click(await cardAt("Alpha note"));
    assert.deepEqual(await shown("#phone-row"), ["Re-tink", "Deeper", "Wire", "Style", "⋯"], "a note: no Run");
    await click([1200, 700]);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 500 });
    for (const clickCount of [1, 2]) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: 900, y: 500, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount });
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor from a double click");
  });

  it("2c. the selected Tink's bar and its menu: Re-tink, Deeper, Wire, Style, ⋯ on the Tink, never on its words; right click, Shift F10 and the keys give the same acts", async () => {
    const bar = () => js<{ hidden: boolean; over: boolean; inside: boolean; role: string; label: string; names: string[] }>(`(() => {
      const r = document.getElementById("phone-row"), t = document.querySelector(".field-card.selected");
      const a = r.getBoundingClientRect(), b = t.getBoundingClientRect();
      return { hidden: r.hidden, over: !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom),
        inside: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, role: r.getAttribute("role"), label: r.getAttribute("aria-label"),
        names: [...r.querySelectorAll("button")].filter((x) => x.offsetWidth).map((x) => x.getAttribute("aria-label") || x.textContent.trim()) };
    })()`);
    const menu = () => js<{ role: string; items: string[]; keys: string[]; focus: string }>(`(() => { const m = document.querySelector("body > .menu"); return m && { role: m.getAttribute("role"), items: [...m.querySelectorAll(".menu-row")].map((e) => (e.getAttribute("role") === "menuitem" ? "" : "!") + (e.getAttribute("aria-label") || e.textContent.trim())), keys: [...m.querySelectorAll(".menu-row")].map((e) => e.dataset.key || ""), focus: document.activeElement.getAttribute("aria-label") || document.activeElement.textContent.trim() }; })()`);
    const right = async (at: Pt) => {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
      await sleep(250);
    };
    for (const [w, h] of SIZES) {
      await openApp(w, h);
      await click(await cardAt("Gamma note"));
      const b = await bar();
      assert.equal(b.hidden, false, `the bar shows on a selected Tink (${w}x${h})`);
      assert.deepEqual(b.names, ["Re-tink", "Go deeper", "Wire", "Style", "More for this Tink"], "the four core acts in order, then ⋯, each with its name");
      assert.deepEqual([b.role, b.label], ["toolbar", "This Tink"], "a toolbar a screen reader names");
      assert.equal(b.over, false, "never over the Tink");
      assert.ok(b.inside, "on the screen");
      // Re-tink from the bar: the Re-tink choice opens (here the browser app's own).
      await click(await spotText("#phone-row", "Re-tink"));
      await until(`!!document.querySelector("dialog[open]")`, "Re-tink from the bar");
      await key("Escape");
      // The keyboard reaches the bar: Tab from the Field goes to its first act; Escape goes back.
      await js(`document.getElementById("canvas-viewport").focus()`);
      await key("Tab");
      assert.equal(await focused(), "BUTTON:Re-tink", "Tab from the Field: the bar's first act");
      await key("ArrowRight");
      assert.equal(await js(`document.activeElement.getAttribute("aria-label")`), "Go deeper", "the arrows go along it");
      await key("Escape");
      assert.equal(await js(`document.activeElement.id`), "canvas-viewport", "Escape: back to the Field, the Tink still selected");
      // R: the same Re-tink, by its key.
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "r", code: "KeyR", windowsVirtualKeyCode: 82, text: "r" });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "r", code: "KeyR", windowsVirtualKeyCode: 82 });
      await until(`!!document.querySelector("dialog[open]")`, "R re-tinks");
      await key("Escape");
      // S: Style, by its key.
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "s", code: "KeyS", windowsVirtualKeyCode: 83, text: "s" });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "s", code: "KeyS", windowsVirtualKeyCode: 83 });
      await until(`!document.getElementById("style-sheet").hidden`, "S opens Style");
      await key("Escape");
      await until(`document.getElementById("style-sheet").hidden`, "Escape closes Style");
      // Right click on a Tink: its menu where the pointer is, the same acts first, each a menuitem with its key.
      const at = await cardAt("Beta note");
      await right(at);
      const m = await menu();
      assert.ok(m, "a right click opens the Tink's menu");
      assert.equal(m.role, "menu");
      assert.deepEqual(m.items.slice(0, 4), ["Re-tink", "Go deeper", "Wire", "Style"], `the core first: ${m.items}`);
      assert.deepEqual(m.items.slice(4), ["Edit", "Copy link", "Duplicate", "More ›", "Delete", "All keys"], "then the frequent, More ›, Delete, the keys");
      assert.deepEqual(m.keys.slice(0, 4), ["R", "G", "W", "S"], "each act shows its key");
      assert.equal(m.focus, "Re-tink", "the focus on its first act");
      const pos = await js<number[]>(`(() => { const r = document.querySelector("body > .menu").getBoundingClientRect(); return [r.left, r.top]; })()`);
      assert.ok(Math.abs(pos[0]! - at[0]) <= 2 && Math.abs(pos[1]! - at[1]) <= 2, `at the pointer (${pos} vs ${at})`);
      assert.equal(await js(`document.getElementById("phone-row").hidden`), true, "the bar stands aside while the menu is open");
      assert.ok((await js<string>(`document.querySelector(".field-card.selected").textContent`)).includes("Beta note"), "the right-clicked Tink is the selected one");
      // More ›: the rare rows in the menu's place, ‹ Back.
      await js(`[...document.querySelectorAll("body > .menu .menu-row")].find((e) => e.textContent.trim() === "More ›").click()`);
      const rare = await menu();
      assert.deepEqual(rare.items, ["‹ Back", "Make this the anchor", "Lock", "Add a file or link"], "the rare rows");
      await key("Escape");
      assert.equal(await js(`document.activeElement.id`), "canvas-viewport", "Escape: the focus back to the Field");
      // Shift F10: the same menu from the keyboard.
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "F10", code: "F10", windowsVirtualKeyCode: 121, modifiers: 8 });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "F10", code: "F10", windowsVirtualKeyCode: 121, modifiers: 8 });
      await until(`document.querySelector("body > .menu")?.getAttribute("role") === "menu"`, "Shift F10 opens the menu");
      assert.equal((await menu()).focus, "Re-tink");
      await key("Escape");
      // Right click on the Field: the menu of that spot.
      await right([w - 120, h / 2]);
      assert.deepEqual((await menu()).items.map((x) => x.replace(/^!/, "")), ["New Tink here", "Paste here"], "the Field's menu");
      await key("Escape");
      // From the bar's ⋯: the rest, the core being in sight.
      await click(await cardAt("Gamma note"));
      await click(await spotText("#phone-row", "⋯"));
      assert.deepEqual((await menu()).items, ["Edit", "Copy link", "Duplicate", "More ›", "Delete"], "the bar's ⋯: no core row again");
      await key("Escape");
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("3. zoom is a small cluster at the bottom right; the counts are More's first line", async () => {
    for (const [w, h] of SIZES) {
      await openApp(w, h);
      const z = await js<{ words: string[]; right: number; bottom: number }>(`(() => { const z = document.getElementById("pill-bottom-right"); const r = z.getBoundingClientRect(); return { words: [...z.querySelectorAll("button")].map((b) => b.textContent.trim()), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom) }; })()`);
      assert.deepEqual(z.words.map((t) => (/%$/.test(t) ? "%" : t)), ["−", "%", "+", "Fit"], `the zoom cluster (${w}x${h})`);
      assert.deepEqual([z.right, z.bottom], [10, 10], "bottom right");
      assert.equal(await js(`getComputedStyle(document.getElementById("pill-bottom-left")).display`), "none", "no counts at the bottom left");
      await click(await spotText("#phone-dock", "More"));
      await until(`!!document.querySelector("body > .menu")`, "More");
      assert.equal(await js(`document.querySelector("body > .menu > :first-child").textContent`), "3 Tinks · 0 boxes · 0 wires", "the counts head More");
      await key("Escape");
    }
  });

  it("4. More is one menu at both sizes (DESIGN-17 section 4): a phone adds Redo, Tidy and Fit, a desk the shortcuts", async () => {
    await openApp(390, 844, "notes", { phone: true });
    await js(`[...document.querySelectorAll("#phone-dock button")].find((b) => b.textContent.trim() === "More").click()`);
    await until(`!!document.querySelector("body > .menu")`, "a phone's More");
    const phone = await js<string[]>(MENU);
    await openApp(1280, 800);
    await click(await spotText("#phone-dock", "More"));
    await until(`!!document.querySelector("body > .menu")`, "a desk's More");
    const desk = await js<string[]>(MENU);
    assert.deepEqual(phone, ["stats", "Redo", "Tidy", "Fit everything"], "a phone's More (the browser app)");
    assert.deepEqual(desk, ["stats", "Tidy", "Keyboard shortcuts"], "a desk's More (the browser app): Tidy is here, not in the dock");
    for (const r of ["Chat", "File or link", "Voice note", "Sketch", "Box", "Theme", "Connect AI", "Docs", "Background"]) assert.ok(!desk.includes(r) && !phone.includes(r), `${r} has its one place elsewhere`);
    await key("Escape");
  });

  it("5. the keyboard reaches everything: Tab goes top bar, Field, dock; the arrows go along the dock; Escape closes Create's row and More; focus shows", async () => {
    for (const [w, h] of SIZES) {
      await openApp(w, h);
      await js(`document.activeElement?.blur()`);
      const order: string[] = [];
      for (let i = 0; i < 15; i++) {
        await key("Tab");
        order.push(await focused());
      }
      const at = (s: string) => order.findIndex((o) => o.startsWith(s));
      assert.deepEqual(order.slice(0, 3), ["pill-top-left:avatar", "pill-top-left:Alpha note▾", "pill-top-left:Search"], `the top bar first (${w}x${h}): ${order}`);
      assert.ok(at("canvas-viewport") > 2 && at("canvas-viewport") < at("phone-dock"), `then the Field, then the dock: ${order}`);
      // A ring shows on the focused button.
      const ring = await js<string>(`getComputedStyle(document.activeElement).outlineStyle`);
      assert.notEqual(ring, "none", "a focus ring");
      await js(`document.querySelector("#phone-dock button").focus()`);
      await key("ArrowRight");
      assert.equal(await focused(), "phone-dock:Add file", "→ goes along the dock");
      await key("ArrowLeft");
      await key("ArrowLeft");
      assert.equal(await focused(), "phone-dock:More", "← comes round");
      await key("Enter");
      await until(`!!document.querySelector("body > .menu")`, "More from the keyboard");
      await key("Escape");
      assert.equal(await js(`!!document.querySelector("body > .menu")`), false, "Escape closes More");
      assert.equal(await focused(), "phone-dock:More", "and the focus is back on More");
      await js(`document.querySelector("#phone-dock button").focus()`);
      await key("Enter");
      assert.equal(await focused(), "phone-types:Tink", "Create opens its kinds, the first one focused");
      await key("ArrowRight");
      assert.equal(await focused(), "phone-types:Chat", "→ goes along the kinds");
      await key("Escape");
      assert.equal(await js(`getComputedStyle(document.getElementById("phone-types")).display`), "none", "Escape closes Create's row");
      assert.equal(await focused(), "phone-dock:Create", "and the focus is back on Create");
      // Every shortcut still works: N makes a Tink.
      await js(`document.activeElement?.blur()`);
      await key("n");
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "N opens a new Tink's editor");
    }
  });

  it("6. light and dark: the bars follow the theme, and axe finds nothing serious", async () => {
    for (const dark of [false, true]) {
      await openApp(1280, 800, "notes", { dark, theme: "system" });
      const bg = await js<string>(`getComputedStyle(document.getElementById("phone-dock")).backgroundColor`);
      const lum = bg.match(/\d+/g)!.slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3;
      assert.ok(dark ? lum < 100 : lum > 180, `the dock in ${dark ? "dark" : "light"} is ${bg}`);
      if (!AXE) continue;
      await click(await spotText("#phone-dock", "Create"));
      await js(fs.readFileSync(AXE, "utf8"));
      const bad = await js<string[]>(`axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] }).then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").filter((v) => v.nodes.some((n) => n.target.some((t) => /phone-|pill-|btn-/.test(String(t))))).map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", ")))`);
      assert.deepEqual(bad, [], `axe in ${dark ? "dark" : "light"}`);
    }
    assert.deepEqual(errors, [], "no error on the page");
  });
  it("7. the Collective's look: the top bar, the dock, Create and a menu wear its tokens, dark by default and light when chosen", async () => {
    // The Collective's values (the service's universe page), as the browser computes them.
    const VOID = {
      // ground: one colour behind every page and thought (0.20.1: light is #f6f5f0, the service's too).
      dark: { ground: "rgb(0, 0, 0)", void: "rgb(0, 0, 0)", ink: "rgb(255, 255, 255)", bg: "rgba(12, 12, 12, 0.84)", border: "rgba(255, 255, 255, 0.24)" },
      light: { ground: "rgb(246, 245, 240)", void: "rgb(255, 255, 255)", ink: "rgb(0, 0, 0)", bg: "rgba(255, 255, 255, 0.88)", border: "rgba(0, 0, 0, 0.22)" },
    } as const;
    for (const [theme, want] of [["", VOID.dark], ["dark", VOID.dark], ["light", VOID.light], ["system", VOID.dark]] as const) {
      await openApp(1280, 800, "notes", { theme, dark: theme === "system" });
      await click(await spotText("#phone-dock", "More"));
      await until(`!!document.querySelector("body > .menu")`, "More");
      const g = await js<Record<string, string[]>>(`(() => {
        const s = (sel) => getComputedStyle(document.querySelector(sel));
        const pill = (sel) => { const c = s(sel); return [c.backgroundColor, c.borderTopColor, c.borderTopWidth, c.borderTopLeftRadius, c.backdropFilter]; };
        const btn = (sel) => { const c = s(sel); return [c.backgroundColor, c.color, c.fontFamily.split(",")[0], c.fontSize, c.borderTopLeftRadius]; };
        const m = s("body > .menu");
        return {
          field: [s("#canvas-viewport").backgroundColor],
          top: pill("#btn-field"), dock: pill("#phone-dock"), zoom: pill("#pill-bottom-right"),
          create: btn("#phone-dock button.primary"), run: btn("#phone-dock button:not(.primary)"),
          menu: [m.backgroundColor, m.borderTopColor, m.borderTopWidth, m.borderTopLeftRadius],
          row: [s("body > .menu .menu-row").fontFamily.split(",")[0], s("body > .menu .menu-row").color],
          tink: [s(".field-card .card-body").fontFamily.split(",")[0]],
        };
      })()`);
      const at = theme || "nothing chosen";
      assert.deepEqual(g.field, [want.ground], `the Field is the ground (${at})`);
      for (const k of ["top", "dock", "zoom"]) assert.deepEqual(g[k], [want.bg, want.border, "1px", "999px", "blur(12px)"], `${k} is the Collective's pill (${at})`);
      assert.deepEqual(g.create, [want.ink, want.void, "ui-monospace", "12px", "999px"], `Create is ink filled, like the Collective's Tink (${at})`);
      assert.deepEqual(g.run, ["rgba(0, 0, 0, 0)", want.ink, "ui-monospace", "12px", "999px"], `a chrome button is the Collective's .btn (${at})`);
      assert.deepEqual(g.menu, [want.void, want.border, "1px", "14px"], `a menu is the void panel (${at})`);
      assert.deepEqual(g.row, ["ui-monospace", want.ink], `menu rows are mono ink (${at})`);
      assert.notEqual(g.tink[0], "ui-monospace", "a Tink keeps its own typeface");
      await key("Escape");
    }
  });
});
