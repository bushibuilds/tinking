// Every Tink is a Tink, in a real (headless) browser on the site build. The anchor of a thought is
// its heading; the owner can choose another; Go deeper makes a thought behind a Tink, which then
// opens it (Open, its count, the browser's back button and ←); and no "Field" is left in what a
// person sees. A tiny server plays the site, as in desk.test.ts.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// DEEPER_PORT moves the server (the browser's port is one above). DEEPER_SHOTS=<dir> saves screenshots.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.DEEPER_PORT) || 7962;
const CDP_PORT = PORT + 1;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.DEEPER_SHOTS || "";
const BROWSER = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);

const note = (id: string, x: number, y: number, text: string) => ({ id, x, y, w: 240, h: 90, text, color: "paper", boxId: null });
const FIELDS: Record<string, unknown> = {
  notes: {
    published: 1, name: "notes", title: "Notes",
    cards: [note("a", 0, 0, "Alpha note\nThe stage is set here."), note("b", 320, 0, "Beta note"), note("c", 0, 170, "Gamma note\nA thought worth going into.")],
    boxes: [], wires: [],
  },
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
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
type Pt = [number, number];
let ws: WebSocket;
let n = 0;
let browser: ChildProcess | null = null;
let server: http.Server | null = null;
let tmp = "";
let page = "";
let pageTarget = "";
let phone = false;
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
/** A click, or on a phone a tap. */
async function press(at: Pt): Promise<void> {
  if (phone) {
    const pt = { x: Math.round(at[0]), y: Math.round(at[1]), id: 0, radiusX: 8, radiusY: 8, force: 0.5 };
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt] });
    await sleep(50);
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(350);
    return;
  }
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  }
  await sleep(250);
}
/** The middle of the element `sel` (or the button with these words inside it), checked to be on top. */
async function spot(sel: string, text = ""): Promise<Pt> {
  const r = await js<{ at: Pt; top: boolean } | null>(`(() => {
    const t = ${JSON.stringify(text)};
    const el = t ? [...document.querySelectorAll(${JSON.stringify(sel)} + " button")].find((b) => b.textContent.trim() === t && b.getBoundingClientRect().width > 0) : document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const at = [b.left + b.width / 2, b.top + b.height / 2];
    const hit = document.elementFromPoint(at[0], at[1]);
    return { at, top: !!hit && (hit === el || el.contains(hit)) };
  })()`);
  assert.ok(r, `no ${text || sel}: ${await js(`[...document.querySelectorAll("#phone-dock button")].filter((b) => b.offsetWidth).map((b) => b.textContent.trim()).join(",")`)}`);
  assert.ok(r.top, `${text || sel} is covered or off screen: ${await js(`(() => { const e = document.elementFromPoint(${r.at[0]}, ${r.at[1]}); return e ? e.outerHTML.slice(0, 160) : "nothing"; })()`)}`);
  return r.at;
}
const card = (text: string) => `[...document.querySelectorAll(".field-card")].find((c) => c.textContent.includes(${JSON.stringify(text)}))`;
const cardAt = (text: string) => js<Pt>(`(() => { const r = ${card(text)}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 20]; })()`);
const heading = () => js<string>(`document.querySelector("#btn-field span").textContent`);
// A row's name: its words, or its label where the words are short (the core row's "Deeper" is "Go deeper").
const MENU_ROWS = `[...document.querySelectorAll("body > .menu .menu-row")].map((e) => e.getAttribute("aria-label") || e.textContent.trim())`;
/** Every word a person can be shown: text, and the labels, titles, placeholders and alts read out or shown on hover. */
const FIELD_WORDS = `(() => {
  const out = [], re = /\\bFields?\\b/;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode()); ) if (!t.parentElement.closest("script,style") && re.test(t.nodeValue)) out.push(t.nodeValue.trim().slice(0, 90));
  for (const el of document.querySelectorAll("[aria-label],[title],[placeholder],[alt]"))
    for (const a of ["aria-label", "title", "placeholder", "alt"]) { const v = el.getAttribute(a); if (v && re.test(v)) out.push(a + ": " + v.slice(0, 90)); }
  if (re.test(document.title)) out.push("title: " + document.title);
  return out;
})()`;
async function noFieldWord(state: string): Promise<void> {
  assert.deepEqual(await js<string[]>(FIELD_WORDS), [], `"Field" is shown (${state})`);
}
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  await sleep(350);
  const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}

async function openApp(width: number, height: number, slug: string | null, { asPhone = false, dark = false } = {}): Promise<void> {
  phone = asPhone;
  const old = pageTarget;
  const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
  pageTarget = targetId;
  page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
  await send("Page.enable");
  await send("Runtime.enable");
  if (old) await send("Target.closeTarget", { targetId: old }, "");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: asPhone ? 2 : 1, mobile: asPhone });
  await send("Emulation.setTouchEmulationEnabled", { enabled: asPhone, maxTouchPoints: asPhone ? 5 : 1 });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
  if (dark) await send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinking:theme","dark")}catch(e){}` });
  // No slug: a fresh browser's one empty thought, by its name (the bare /app/ of a browser that keeps nothing goes to the Collective, audit of 0.27.0).
  await send("Page.navigate", { url: slug ? `${ORIGIN}/app/#import=@tink/${slug}` : `${ORIGIN}/app/?field=main` });
  const count = slug ? (FIELDS[slug] as { cards: unknown[] }).cards.length : 0;
  await until(`document.querySelectorAll(".field-card").length === ${count} && !!document.querySelector("#btn-field span")?.textContent`, `the ${slug ?? "empty"} thought`);
  await sleep(500);
}
/** Opens a Tink's menu: a desk's right click on it, a phone's ⋯ over it; `rare` opens its More ›. */
async function tinkMenu(text: string, rare = false): Promise<string[]> {
  const at = await cardAt(text);
  if (phone) {
    await press(at);
    await press(await spot("#phone-row button:last-child"));
  } else {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 });
    await sleep(250);
  }
  await until(`!!document.querySelector("body > .menu .menu-row")`, `the menu of "${text}"`);
  if (rare) await pick("More ›");
  return js<string[]>(MENU_ROWS);
}
async function pick(row: string): Promise<void> {
  await js(`[...document.querySelectorAll("body > .menu .menu-row")].find((e) => (e.getAttribute("aria-label") || e.textContent.trim()) === ${JSON.stringify(row)}).click()`);
  await sleep(300);
}
async function away(): Promise<void> {
  await js(`document.querySelector("body > .menu") && document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await sleep(150);
  await press([phone ? 40 : 1200, phone ? 600 : 700]);
}

describe("every Tink is a Tink: the anchor, Go deeper and Open, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-deeper-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    // Another browser already on the debugging port would be driven instead of ours: say so and stop.
    const busy = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then(() => true, () => false);
    assert.equal(busy, false, `port ${CDP_PORT} is taken by another browser: set DEEPER_PORT`);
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

  it("0. a fresh browser opens on one empty thought, with no words in it and nothing that teaches, at 390 by touch and at 1440", async () => {
    for (const [w, h, asPhone] of [[390, 844, true], [1440, 900, false]] as const) {
      await openApp(w, h, null, { asPhone });
      await sleep(600);
      const at = `${w}x${h}`;
      assert.equal(await heading(), "Empty thought", at);
      const seen = await js<{ cards: number; boxes: string; inkKids: number; toast: string; phoneHint: string; studioHint: string; words: string }>(`(() => ({
        cards: document.querySelectorAll(".field-card").length,
        boxes: document.getElementById("box-layer").innerText.trim(),
        inkKids: document.getElementById("ink-layer").childElementCount,
        toast: document.getElementById("toast").classList.contains("show") ? document.getElementById("toast").textContent : "",
        phoneHint: (() => { const e = document.getElementById("phone-hint"); return e && !e.hidden && e.offsetWidth ? e.textContent : ""; })(),
        studioHint: document.getElementById("studio-hint").textContent,
        words: document.body.innerText,
      }))()`);
      assert.equal(seen.cards, 0, `${at}: no Tinks`);
      assert.equal(seen.boxes, "", `${at}: no boxes`);
      assert.equal(seen.inkKids, 0, `${at}: no ink`);
      assert.equal(seen.toast, "", `${at}: no toast`);
      assert.equal(seen.phoneHint, "", `${at}: no line over the dock`);
      assert.equal(seen.studioHint, "", `${at}: no editor hint`);
      assert.doesNotMatch(seen.words, /hello|double-click|tap to|drag to|try it|start by|got it|how it works|demo/i, `${at}: nothing teaches`);
    }
    assert.deepEqual(errors, [], "no page errors");
  });

  it("1. no \"Field\" is shown: a fresh browser's empty thought, its menus, a Tink's menu, Search, and a new empty thought", async () => {
    await openApp(1280, 800, null);
    assert.equal(await heading(), "Empty thought", "a fresh browser opens on one empty thought");
    await noFieldWord("the first empty thought");
    await openApp(1280, 800, "notes");
    await press(await spot("#btn-field"));
    await until(`document.getElementById("btn-field").getAttribute("aria-expanded") === "true"`, "the menu of the thought");
    assert.equal((await js<string[]>(MENU_ROWS)).includes("Rename"), false, "a thought is known by its face: no Rename (R3)");
    await noFieldWord("the menu of the thought");
    await away();
    // DESIGN-17 section 4: More is the dock's, not a ⋯ in the top bar.
    await press(await spot("#phone-dock", "More"));
    await until(`!!document.querySelector("body > .menu")`, "More");
    await noFieldWord("More");
    await away();
    const rows = await tinkMenu("Beta note");
    assert.ok(rows.includes("Go deeper"), `a Tink's menu: ${rows}`);
    await pick("More ›");
    assert.ok((await js<string[]>(MENU_ROWS)).includes("Make this the anchor"), "its More › has Make this the anchor");
    await noFieldWord("a Tink's menu");
    await away();
    await press(await spot("#search-input"));
    await until(`document.activeElement?.id === "search-input"`, "Search");
    await noFieldWord("Search");
    await js(`document.activeElement && document.activeElement.blur()`);
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(200);
    // A new thought, empty.
    await press(await spot("#btn-field"));
    await until(`!!document.querySelector("body > .menu .menu-row")`, "the menu of the thought");
    await pick("New thought");
    // R3: no name is asked; the empty thought is shown as "Empty thought".
    await until(`document.querySelectorAll(".field-card").length === 0 && document.querySelector("#btn-field span").textContent === "Empty thought"`, "the empty thought");
    await sleep(400);
    await noFieldWord("an empty thought");
    assert.deepEqual(errors, [], "no page errors");
  });

  it("3. the bare /app/: a browser that keeps no thought made there goes to the Collective; one that does opens them, with today's names", async () => {
    // Nothing kept: straight to the Collective, and nothing is made in this browser.
    await openApp(390, 844, null, { asPhone: true });
    await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
    await send("Page.navigate", { url: `${ORIGIN}/app/` });
    await until(`location.pathname === "/"`, "the Collective");
    // Only an empty thought, opened by its name and left empty: the same.
    await send("Page.navigate", { url: `${ORIGIN}/app/?field=main` });
    await until(`document.querySelector("#btn-field span")?.textContent === "Empty thought"`, "the empty thought by its name");
    await sleep(800);
    await send("Page.navigate", { url: `${ORIGIN}/app/` });
    await until(`location.pathname === "/"`, "the Collective, the empty thought left empty");
    // A thought made here: the bare /app/ opens it, and the Tink that needs AI says Connect AI, never NEEDS INSTALL.
    await openApp(390, 844, "notes", { asPhone: true });
    await send("Page.navigate", { url: `${ORIGIN}/app/` });
    await sleep(1500);
    await until(`location.pathname === "/app/" && document.querySelectorAll(".field-card").length >= 3`, "the thoughts kept here");
    // A Tink of the person's own that needs AI, written in the first empty thought.
    await openApp(390, 844, null, { asPhone: true });
    await press(await spot("#phone-dock", "Create"));
    await press(await spot("#phone-types", "Tink"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
    await send("Input.insertText", { text: "/ai Say what this is" });
    await js(`[...document.querySelectorAll("#studio-popover button")].find((b) => b.textContent.trim() === "Save").click()`);
    await until(`document.querySelectorAll(".field-card").length === 1`, "the AI Tink");
    await sleep(600);
    const words = await js<string>(`document.body.innerText`);
    assert.ok(!/needs install/i.test(words), "no NEEDS INSTALL");
    assert.ok(/connect ai/i.test(await js<string>(`[...document.querySelectorAll(".status-stamp")].map((s) => s.textContent).join(" ")`)), "the stamp says Connect AI");
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("2. the anchor is the heading and has a quiet mark; the owner changes it; undo, redo and delete fall back", async () => {
    await openApp(1280, 800, "notes");
    assert.equal(await heading(), "Alpha note", "the first Tink made is the anchor, its first line the heading");
    assert.equal(await js(`${card("Alpha note")}.classList.contains("is-anchor")`), true);
    assert.equal(await js(`getComputedStyle(${card("Alpha note")}, "::after").content`), "none", "the mark rests hidden");
    let rows = await tinkMenu("Alpha note", true);
    assert.equal(rows.includes("Make this the anchor"), false, "the anchor is not offered to itself");
    assert.equal(await js(`getComputedStyle(${card("Alpha note")}, "::after").content`), '"Anchor"', "selected: the mark shows");
    await away();
    rows = await tinkMenu("Beta note", true);
    assert.ok(rows.includes("Make this the anchor"), `${rows}`);
    await pick("Make this the anchor");
    await until(`document.querySelector("#btn-field span").textContent === "Beta note"`, "Beta as the heading");
    assert.equal(await js(`${card("Alpha note")}.classList.contains("is-anchor")`), false);
    await away();
    await press(await spot("#phone-dock", "Undo"));
    await until(`document.querySelector("#btn-field span").textContent === "Alpha note"`, "undo");
    await press(await spot("#phone-dock", "Redo"));
    await until(`document.querySelector("#btn-field span").textContent === "Beta note"`, "redo");
    // The anchor deleted: the oldest left takes its place.
    await tinkMenu("Beta note");
    await pick("Delete");
    await until(`document.querySelector("#btn-field span").textContent === "Alpha note"`, "the fallback");
    assert.deepEqual(errors, [], "no page errors");
  });

  for (const [label, w, h, asPhone] of [["desktop", 1280, 800, false], ["phone", 390, 844, true]] as const) {
    it(`3. Go deeper, Open and back (${label})`, async () => {
      await openApp(w, h, "notes", { asPhone, dark: true });
      await shot(`${label}-1-anchor-heading`);
      const parent = await js<string>(`new URL(location.href).searchParams.get("field")`);
      const rows = await tinkMenu("Gamma note");
      assert.deepEqual(rows.slice(0, 4), ["Re-tink", "Go deeper", "Wire", "Style"], `the core acts lead a Tink's menu: ${rows}`);
      await shot(`${label}-2-go-deeper-menu`);
      await pick("Go deeper");
      await until(`document.querySelector("#btn-field span").textContent === "Gamma note" && document.querySelectorAll(".field-card").length === 1`, "the new thought, its anchor the copy");
      assert.equal(await js(`${card("A thought worth going into.")} !== undefined`), true, "the copy keeps the words");
      assert.equal(await js(`getComputedStyle(document.getElementById("btn-up")).display !== "none"`), true, "← is shown inside");
      await noFieldWord("inside a new thought");
      // Back with the browser: the Tink is deep now, a stack behind it and one Tink behind it.
      await js(`history.back()`);
      await until(`new URL(location.href).searchParams.get("field") === ${JSON.stringify(parent)} && document.querySelectorAll(".field-card").length === 3`, "back in the first thought");
      await until(`${card("Gamma note")}.classList.contains("is-deep") && ${card("Gamma note")}.querySelector(".deep-open").textContent === "1"`, "a deep Tink with its count");
      assert.notEqual(await js(`getComputedStyle(${card("Gamma note")}).boxShadow`), "none", "the stack is drawn");
      assert.equal(await js(`getComputedStyle(document.getElementById("btn-up")).display`), "none", "no ← at the top");
      await shot(`${label}-3-deep-tink`);
      // Its menu says Open now; the count opens it too.
      assert.ok((await tinkMenu("Gamma note")).includes("Open"), "Open in its menu");
      if (phone) assert.equal(await js(`!document.querySelector("#phone-row").hidden && [...document.querySelectorAll("#phone-row button")].some((b) => !b.hidden && b.textContent === "Open")`), true, "Open over the selected Tink");
      await away();
      await press(await spot(".is-deep .deep-open"));
      await until(`document.querySelector("#btn-field span").textContent === "Gamma note" && document.querySelectorAll(".field-card").length === 1`, "in again by its count");
      // A second Tink inside, then ← comes back, and the count says two.
      await press(await spot("#phone-dock", "Create"));
      await press(await spot("#phone-types", "Tink"));
      await until(`document.getElementById("studio-popover").classList.contains("open")`, "the editor");
      await send("Input.insertText", { text: "Deeper still" });
      await js(`[...document.querySelectorAll("#studio-popover button")].find((b) => b.textContent.trim() === "Save").click()`);
      await until(`document.querySelectorAll(".field-card").length === 2`, "the second Tink inside");
      await away();
      await shot(`${label}-4-inside`);
      await press(await spot("#btn-up"));
      await until(`document.querySelectorAll(".field-card").length === 3 && ${card("Gamma note")}?.querySelector(".deep-open")?.textContent === "2"`, "back by ←, two behind it");
      assert.deepEqual(errors, [], "no page errors");
    });
  }
});
