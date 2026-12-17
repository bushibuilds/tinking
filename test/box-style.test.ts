// Bordered boxes in a real (headless) browser: a box's border shows in its colour, and the Style choices
// beside its colours set line, weight, corners and fill, each read back from the computed style.
// A tiny server plays the site (the built page at /app/, the test's Field at /api/f/tink/<slug>); the
// app opens it through #import=, so the published border comes in through the import too.
//
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// BOX_STYLE_PORT moves the server (the browser's port is one above). BOX_SHOTS=<dir> saves screenshots.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.BOX_STYLE_PORT) || 7984;
const CDP_PORT = PORT + 1;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.BOX_SHOTS || "";
const BROWSER = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);

const note = (id: string, x: number, y: number, text: string, boxId: string) => ({ id, x, y, w: 200, h: 70, text, color: "paper", boxId });
const box = (id: string, title: string, x: number, y: number, color: string, border?: Record<string, string>) => ({ id, title, x, y, w: 300, h: 210, color, ...(border ? { border } : {}) });
const FIELD = {
  published: 1,
  name: "boxes",
  title: "Boxes",
  boxes: [
    box("plain", "Default", 0, 0, "paper"),
    box("dash", "Dashed, medium", 360, 0, "sky", { line: "dashed", weight: "medium" }),
    box("dot", "Dotted, square", 0, 270, "sage", { line: "dotted", corners: "square" }),
    box("soft", "Thick, soft fill", 360, 270, "peach", { weight: "thick", fill: "soft" }),
  ],
  cards: [
    note("a", 24, 50, "A thin line, rounded", "plain"),
    note("b", 384, 50, "Sky, dashed", "dash"),
    note("c", 24, 320, "Sage, dotted", "dot"),
    note("d", 384, 320, "Peach, a faint wash", "soft"),
  ],
  wires: [],
};

function serve(siteDir: string) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const p = new URL(req.url || "/", ORIGIN).pathname;
    if (p === "/app/" || p === "/app/sw.js") {
      res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(siteDir, p.endsWith(".js") ? "sw.js" : "index.html")));
      return;
    }
    if (p === "/api/f/tink/boxes") {
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify({ field: FIELD, by: "tink", listed: true, publishedAt: "2026-12-14T00:00:00Z", updatedAt: "2026-12-14T00:00:00Z" }));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not here");
  };
}

type Msg = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } };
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
async function click(at: [number, number]): Promise<void> {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  }
  await sleep(250);
}
/** The middle of an element, checked to be on top. */
async function spot(selector: string): Promise<[number, number]> {
  const r = await js<{ at: [number, number]; top: boolean } | null>(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el || !el.getBoundingClientRect().width) return null;
    const b = el.getBoundingClientRect();
    const at = [b.left + b.width / 2, b.top + b.height / 2];
    const hit = document.elementFromPoint(at[0], at[1]);
    return { at, top: !!hit && (hit === el || el.contains(hit)) };
  })()`);
  assert.ok(r, `no ${selector}`);
  assert.ok(r.top, `${selector} is covered or off screen`);
  return r.at;
}
const boxSel = (id: string) => `.field-box[data-box-id="${id}"]`;
/** The border as the browser draws it. */
const drawn = (id: string) =>
  js<{ style: string; width: string; radius: string; color: string; bg: string }>(`(() => {
    const s = getComputedStyle(document.querySelector(${JSON.stringify(boxSel(id))}));
    return { style: s.borderTopStyle, width: s.borderTopWidth, radius: s.borderTopLeftRadius, color: s.borderTopColor, bg: s.backgroundColor };
  })()`);
const transparent = (c: string) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c) || /\/ 0\)$/.test(c);

async function openApp({ dark = false } = {}): Promise<void> {
  const old = pageTarget;
  const { targetId } = (await send("Target.createTarget", { url: "about:blank" }, "")) as { targetId: string };
  pageTarget = targetId;
  page = ((await send("Target.attachToTarget", { targetId, flatten: true }, "")) as { sessionId: string }).sessionId;
  await send("Page.enable");
  await send("Runtime.enable");
  if (old) await send("Target.closeTarget", { targetId: old }, "");
  await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 2, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await send("Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "all" });
  await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/boxes` });
  await until(`document.querySelectorAll(".field-box").length === 4 && document.querySelectorAll(".field-card").length === 4`, "the boxes Field");
  await sleep(600);
}
async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  await sleep(300);
  const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(data, "base64"));
}

describe("bordered boxes, styled per box, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-box-style-"));
    const siteDir = path.join(tmp, "app");
    const built = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-site.mjs"), "--out", siteDir], { cwd: ROOT, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    server = http.createServer(serve(siteDir));
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(PORT, "127.0.0.1", () => resolve()));
    browser = spawn(BROWSER!, ["--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--no-default-browser-check", "--window-size=1100,760", "about:blank"], { stdio: "ignore" });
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

  it("1. every box is bordered: 1 px solid in its colour (the ink, faint, uncoloured), rounded, no fill; published styles come in", async () => {
    for (const dark of [false, true]) {
      await openApp({ dark });
      const plain = await drawn("plain");
      assert.deepEqual([plain.style, plain.width, plain.radius], ["solid", "1px", "14px"], `the default (${dark ? "dark" : "light"})`);
      assert.ok(!transparent(plain.color), `an uncoloured box has a line: ${plain.color}`);
      assert.ok(transparent(plain.bg), `and no fill: ${plain.bg}`);
      const dash = await drawn("dash");
      assert.deepEqual([dash.style, dash.width], ["dashed", "2px"], "dashed, medium");
      assert.notEqual(dash.color, plain.color, "a sky box's line is its colour");
      const dot = await drawn("dot");
      assert.deepEqual([dot.style, dot.radius], ["dotted", "0px"], "dotted, square");
      const soft = await drawn("soft");
      assert.equal(soft.width, "3px", "thick");
      assert.ok(!transparent(soft.bg), `a soft fill: ${soft.bg}`);
      await shot(`boxes-${dark ? "dark" : "light"}.png`);
    }
  });

  it("2. Style beside the colours: each choice sets the box's border, and the page shows it", async () => {
    await openApp();
    await click(await spot(`${boxSel("plain")} .box-meta span`));
    await until(`!!document.querySelector(${JSON.stringify(`${boxSel("plain")} .box-colors .box-style-btn`)})`, "the box's colours and Style");
    assert.equal(await js(`getComputedStyle(document.querySelector(${JSON.stringify(`${boxSel("plain")} .box-style`)})).display`), "none", "Style starts closed");
    await click(await spot(`${boxSel("plain")} .box-style-btn`));
    const rows = await js<string[]>(`[...document.querySelectorAll(${JSON.stringify(`${boxSel("plain")} .box-style > div`)})].map((r) => r.innerText.replace(/\\s+/g, " ").trim())`);
    assert.deepEqual(rows, ["Line Solid Dashed Dotted None", "Weight Thin Medium Thick", "Corners Rounded Square", "Fill Off Soft"], "four rows of words");
    await shot("controls-light.png");
    const pick = async (choice: string) => {
      await click(await spot(`${boxSel("plain")} [data-box-style="${choice}"]`));
      await until(`document.querySelector(${JSON.stringify(`${boxSel("plain")} [data-box-style="${choice}"]`)})?.getAttribute("aria-pressed") === "true"`, `${choice} pressed`);
      return drawn("plain");
    };
    for (const [line, style] of [["dashed", "dashed"], ["dotted", "dotted"], ["solid", "solid"]] as const) {
      assert.equal((await pick(`line:${line}`)).style, style, `line ${line}`);
    }
    const none = await pick("line:none");
    assert.ok(transparent(none.color), `line none: ${none.color}`);
    await pick("line:solid");
    for (const [w, px] of [["medium", "2px"], ["thick", "3px"], ["thin", "1px"]] as const) {
      assert.equal((await pick(`weight:${w}`)).width, px, `weight ${w}`);
    }
    assert.equal((await pick("corners:square")).radius, "0px", "square");
    assert.equal((await pick("corners:rounded")).radius, "14px", "rounded");
    assert.ok(!transparent((await pick("fill:soft")).bg), "fill soft");
    assert.ok(transparent((await pick("fill:off")).bg), "fill off");
    // The panel stays open through the changes, and the engine has what the page shows.
    assert.equal(await js(`getComputedStyle(document.querySelector(${JSON.stringify(`${boxSel("plain")} .box-style`)})).display`), "grid", "still open");
    await pick("line:dashed");
    await pick("fill:soft");
    // Undo takes the last change back.
    await js(`document.activeElement?.blur()`);
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 4 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 4 });
    await until(`getComputedStyle(document.querySelector(${JSON.stringify(boxSel("plain"))})).backgroundColor.match(/rgba\\(0, 0, 0, 0\\)|transparent/)`, "undo takes the fill back");
    assert.equal((await drawn("plain")).style, "dashed", "and keeps the line before it");
  });

  it("3. dark: the controls and the borders follow the theme", async () => {
    await openApp({ dark: true });
    await click(await spot(`${boxSel("dash")} .box-meta span`));
    await click(await spot(`${boxSel("dash")} .box-style-btn`));
    const bg = await js<string>(`getComputedStyle(document.querySelector(${JSON.stringify(`${boxSel("dash")} .box-style`)})).backgroundColor`);
    const lum = bg.match(/\d+/g)!.slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3;
    assert.ok(lum < 100, `the panel is dark: ${bg}`);
    await shot("controls-dark.png");
    assert.deepEqual(errors, [], "no error on the page");
  });
});
