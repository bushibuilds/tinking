// Overlay text looks and button Tinks, in a real (headless) browser: each look and background applied
// is checked in the styles the browser computes; a button's web link opens, its Tink link jumps, a
// refused link does neither; Create makes a button and its settings set its shape. The harness is
// desk.test.ts's (the built site at /app/, the test's Fields at /api/f/tink/<slug>).
//
// Needs a Chromium-family browser; skipped without one. AXE_PATH adds the accessibility check.
// TEXTBTN_PORT moves the server (the browser's is one above). TEXTBTN_SHOTS=<dir> saves screenshots.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.TEXTBTN_PORT) || 8364;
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
const SHOTS = process.env.TEXTBTN_SHOTS || "";

const PRESETS = ["classic", "typewriter", "strong", "serif", "neon", "marker"] as const;
const BGS = ["none", "solid", "soft", "outline"] as const;
const INK: Record<string, string | undefined> = { classic: undefined, typewriter: "#2563eb", strong: "#dc2626", serif: undefined, neon: "#22d3ee", marker: "#16a34a" };
const WORDS: Record<string, string> = { classic: "Classic look", typewriter: "Typewriter look", strong: "Strong look", serif: "Serif look", neon: "Neon look", marker: "Marker look" };
const FIRST_FACE: Record<string, RegExp> = { classic: /system-ui/, typewriter: /American Typewriter/, strong: /Impact/, serif: /Didot/, neon: /ui-rounded/, marker: /Marker Felt/ };

const looks = PRESETS.flatMap((p, r) =>
  BGS.map((b, c) => ({
    id: `t-${p}-${b}`, x: c * 250, y: r * 120, w: 220, h: 90, color: "paper", boxId: null,
    text: `${WORDS[p]}\n${b === "none" ? "no background" : b}`,
    meta: { textStyle: { preset: p, size: 20, align: "center", ...(b === "none" ? {} : { bg: b }), ...(INK[p] ? { color: INK[p] } : {}) } },
  })),
);
const btn = (id: string, y: number, text: string, ts: Record<string, unknown>) => ({ id, x: 1060, y, w: 200, h: 60, color: "paper", boxId: null, text, meta: { textStyle: ts } });
const buttons = [
  btn("b-web", 0, "/button Sign up\nhttps://example.com/join", { shape: "pill", fill: "#dc2626", preset: "strong", size: 16 }),
  btn("b-tink", 110, "/button Read the classic\n[[tink:t-classic-none]]", { shape: "rounded", fill: "#2563eb", preset: "classic" }),
  btn("b-circle", 220, "/button Go\nexample.org", { shape: "circle", fill: "#facc15", color: "#000000", preset: "marker", size: 22 }),
  btn("b-field", 360, "/button Next Field\n[[field:notes]]", { shape: "square", fill: "#16a34a", preset: "typewriter" }),
  btn("b-mail", 470, "/button Say hello\nmailto:tink@tinking.app", { preset: "serif", italic: true }),
  btn("b-bad", 580, "/button Not allowed\njavascript:alert(1)", { shape: "rounded", fill: "#7c3aed", preset: "neon" }),
];
const FIELDS: Record<string, { cards: unknown[] } & Record<string, unknown>> = {
  looks: { published: 1, name: "looks", title: "Looks", cards: [...looks, ...buttons], boxes: [], wires: [] },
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

async function openApp(width: number, height: number, { phone = false, theme = "" } = {}): Promise<void> {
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
  await send("Page.navigate", { url: `${ORIGIN}/app/#import=@tink/looks` });
  await until(`document.querySelectorAll(".field-card").length === ${FIELDS.looks!.cards.length}`, "the looks Field");
  await sleep(600);
}
/** Fit everything on screen (the zoom cluster's Fit). */
async function fit(): Promise<void> {
  await js(`document.getElementById("btn-fit").click()`);
  await sleep(700);
}

describe("overlay looks and button Tinks, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-textbtn-"));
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

  it("1. each look and each background, as the browser computes them", async () => {
    await openApp(1280, 800);
    const got = await js<Record<string, { face: string; weight: string; transform: string; shadow: string; hl: string | null; on: string | null; stroke: string; strokeInk: string; ink: string }>>(`(() => {
      const out = {};
      for (const c of document.querySelectorAll('.field-card[data-card-id^="t-"]')) {
        const body = getComputedStyle(c.querySelector(".card-body"));
        const hl = c.querySelector(".card-line > .hl");
        out[c.dataset.cardId] = { face: body.fontFamily, weight: body.fontWeight, transform: body.textTransform, shadow: body.textShadow, hl: hl ? getComputedStyle(hl).backgroundColor : null, on: hl ? getComputedStyle(hl).color : null, stroke: body.webkitTextStrokeWidth, strokeInk: body.webkitTextStrokeColor, ink: body.color };
      }
      return out;
    })()`);
    const rgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
    for (const p of PRESETS) {
      for (const b of BGS) {
        const g = got[`t-${p}-${b}`];
        assert.ok(g, `t-${p}-${b} is drawn`);
        assert.match(g.face, FIRST_FACE[p]!, `${p}: its typeface (${g.face})`);
        assert.equal(g.transform, p === "strong" ? "uppercase" : "none", `${p}: capitals`);
        assert.equal(g.shadow !== "none", p === "neon", `${p}: a glow only on Neon (${g.shadow})`);
        if (INK[p] && b === "none") assert.equal(g.ink, rgb(INK[p]!), `${p}: the words in its colour`);
        if (INK[p] && b === "outline") assert.equal(g.strokeInk, rgb(INK[p]!), `${p}/outline: the outline in its colour`);
        if (b === "solid" || b === "soft") {
          assert.ok(g.hl, `${p}/${b}: each line's words on a pill`);
          if (INK[p]) {
            const want = rgb(INK[p]!);
            if (b === "solid") assert.equal(g.hl, want, `${p}/solid: the pill in the colour`);
            else assert.match(g.hl!, /^(rgba\(|color\(srgb )/, `${p}/soft: a see-through pill (${g.hl})`);
          }
          assert.notEqual(g.on, g.hl, `${p}/${b}: the words read on the pill`);
        } else assert.equal(g.hl, null, `${p}/${b}: no pill`);
        assert.equal(parseFloat(g.stroke) > 0, b === "outline", `${p}/${b}: an outline only with Outline (${g.stroke})`);
      }
    }
    // A pill hugs each line: a wrapped line's pill is two boxes, not one block.
    const rects = await js<number>(`document.querySelector('[data-card-id="t-classic-solid"] .card-line > .hl').getClientRects().length`);
    assert.ok(rects >= 1, "the pill is inline");
    await fit();
    await shot("desktop-dark-field");
  });

  it("2. buttons: shape, fill and face; a refused link says so", async () => {
    const g = await js<Record<string, { radius: string; bg: string; color: string; w: number; h: number; face: string; go: string }>>(`(() => {
      const out = {};
      for (const c of document.querySelectorAll(".field-card.is-button-card")) {
        const b = c.querySelector(".tk-btn"), s = getComputedStyle(b), r = b.getBoundingClientRect();
        out[c.dataset.cardId] = { radius: s.borderTopLeftRadius, bg: s.backgroundColor, color: s.color, w: Math.round(r.width), h: Math.round(r.height), face: s.fontFamily, go: c.querySelector(".tk-btn-go").textContent };
      }
      return out;
    })()`);
    assert.deepEqual(Object.keys(g).sort(), buttons.map((b) => b.id).sort(), "six buttons drawn as buttons");
    assert.equal(g["b-web"]!.bg, "rgb(220, 38, 38)", "the fill");
    assert.equal(g["b-web"]!.color, "rgb(255, 255, 255)", "white words on a dark fill");
    assert.ok(parseFloat(g["b-web"]!.radius) >= g["b-web"]!.h / 2, "a pill");
    assert.equal(g["b-field"]!.radius, "0px", "a square");
    assert.ok(Math.abs(g["b-circle"]!.w - g["b-circle"]!.h) <= 1, `a circle is round (${g["b-circle"]!.w}x${g["b-circle"]!.h})`);
    assert.equal(g["b-circle"]!.radius, "50%", "a circle");
    assert.equal(g["b-circle"]!.color, "rgb(0, 0, 0)", "its own text colour");
    assert.match(g["b-field"]!.face, /American Typewriter/, "the font is the look's");
    assert.equal(g["b-web"]!.go, "↗ example.com/join", "the way out, shown before leaving");
    assert.equal(g["b-bad"]!.go, "Link not allowed", "javascript: is refused");
    assert.equal(await js(`document.querySelector('[data-card-id="b-web"] .tk-btn').title`), "Opens example.com/join");
  });

  it("3. a click selects a button; a double click follows it: a web address opens, a Tink is jumped to, a refused link goes nowhere", async () => {
    await openApp(1280, 800);
    await fit();
    await click(await buttonAt("b-web"));
    assert.equal(await js(`document.querySelector('[data-card-id="b-web"]').classList.contains("selected")`), true, "one click selects it");
    assert.deepEqual(await js(`window.__opened`), [], "and opens nothing");
    assert.equal(await js(`getComputedStyle(document.querySelector('[data-card-id="b-web"] .tk-btn-go')).visibility`), "visible", "selected, it shows where it goes");
    await click(await buttonAt("b-web"), 2);
    await until(`window.__opened.length === 1`, "the web address opened");
    assert.deepEqual(await js(`window.__opened`), ["https://example.com/join"]);
    // Its link chip follows it too.
    await js(`document.querySelector('[data-card-id="b-web"] .tk-btn-go').click()`);
    assert.equal(await js(`window.__opened.length`), 2, "the chip opens it too");
    await click(await buttonAt("b-bad"), 2);
    assert.equal(await js(`window.__opened.length`), 2, "a refused link opens nothing");
    // A Tink: jumped to, and selected.
    await click(await buttonAt("b-tink"), 2);
    await until(`document.querySelector('[data-card-id="t-classic-none"]').classList.contains("selected")`, "the linked Tink selected");
    await sleep(500);
    const mid = await js<number[]>(`(() => { const r = document.querySelector('[data-card-id="t-classic-none"]').getBoundingClientRect(); return [r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2].map(Math.round); })()`);
    assert.ok(Math.abs(mid[0]!) < 40 && Math.abs(mid[1]!) < 60, `the camera is on it (${mid})`);
  });

  it("4. Create makes a button; its settings set shape, size, fill and link; the editor's look row", async () => {
    await openApp(1280, 800);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 500 });
    await click(await spotText("#phone-dock", "Create"));
    await click(await spotText("#phone-types", "Button"));
    await until(`document.getElementById("studio-popover").classList.contains("open")`, "the new button's editor");
    assert.equal(await js(`document.getElementById("studio-textarea").value`), "/button Button");
    await send("Input.insertText", { text: "Buy" });
    // Its settings are in Style, the one sheet (0.20.1: it opens from the editor's Style button).
    await click(await spotText("#studio-popover", "Style"));
    assert.deepEqual(await js(`[...document.querySelectorAll("#style-sheet .ts-row")].map((r) => r.getAttribute("aria-label"))`), ["Font", "Text", "Shape", "Size", "Fill", "Link"], "its settings");
    await click(await spotText("#style-sheet", "Circle"));
    await click(await spotText("#style-sheet", "L"));
    await click(await spotText("#style-sheet", "Neon"));
    await js(`(() => { const b = [...document.querySelectorAll('#style-sheet [aria-label="Fill Red"]')][0]; b.click(); })()`);
    await js(`(() => { const i = document.querySelector("#style-sheet .ts-link"); i.value = "[[tink:t-strong-solid]]"; i.dispatchEvent(new Event("change")); })()`);
    assert.equal(await js(`document.getElementById("studio-textarea").value`), "/button Buy\n[[tink:t-strong-solid]]", "the link is the button's second line");
    await shot("desktop-dark-button-settings");
    await click(await spotText("#studio-popover", "Save"));
    const made = await until<string>(`(() => { const c = [...document.querySelectorAll(".field-card.is-button-card")].find((c) => c.textContent.includes("Buy")); return c && c.className; })()`, "the new button");
    assert.match(made, /tshape-circle/);
    assert.match(made, /tsp-neon/);
    // The editor of a note: Style opens the looks, each name in its own face (the row wraps in the sheet).
    await openEditor("t-serif-none");
    await click(await spotText("#studio-popover", "Style"));
    const row = await js<{ names: string[]; faces: string[] }>(`(() => { const bs = [...document.querySelectorAll('#style-sheet [aria-label="Font"] button')]; return { names: bs.map((b) => b.textContent), faces: bs.map((b) => getComputedStyle(b).fontFamily.split(",")[0].replace(/"/g, "")) }; })()`);
    assert.deepEqual(row.names, ["Classic", "Typewriter", "Strong", "Serif", "Neon", "Marker"]);
    assert.deepEqual(row.faces, ["system-ui", "American Typewriter", "Impact", "Didot", "ui-rounded", "Marker Felt"], "each name in itself");
    await click(await spotText("#style-sheet", "Soft"));
    await until(`document.querySelector('[data-card-id="t-serif-none"]').classList.contains("tsb-soft")`, "Soft applied while editing");
    await shot("desktop-dark-editor-look");
    if (AXE) {
      await js(fs.readFileSync(AXE, "utf8"));
      const bad = await js<string[]>(`axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] }).then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").filter((v) => v.nodes.some((n) => n.target.some((t) => /ts-|tk-btn|studio|style-sheet/.test(String(t))))).map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", ")))`);
      assert.deepEqual(bad, [], "axe on the look rows and buttons");
    }
    assert.deepEqual(errors, [], "no error on the page");
  });

  it("5. screenshots: light and dark, desktop and phone", { skip: SHOTS ? false : "TEXTBTN_SHOTS not set" }, async () => {
    for (const theme of ["light", "dark"]) {
      for (const [w, h, phone] of [[1280, 800, false], [390, 844, true]] as const) {
        const tag = `${phone ? "phone" : "desktop"}-${theme}`;
        await openApp(w, h, { phone, theme });
        await fit();
        await shot(`${tag}-field`);
        if (phone) {
          // Closer: the looks at the left, then the buttons at the right.
          for (const [x, y] of [[110, 430], [300, 430]]) {
            await fit();
            for (let i = 0; i < 4; i++) await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: -120, modifiers: 2 });
            await sleep(500);
            await shot(`${tag}-field-${x < 200 ? "looks" : "buttons"}`);
          }
        }
        // A button's settings, then a note's look row.
        await openEditor("b-circle");
        await js(`document.getElementById("studio-style").click()`);
        await sleep(300);
        await shot(`${tag}-button-settings`);
        await openEditor("t-neon-solid");
        await js(`document.getElementById("studio-style").click()`);
        await sleep(300);
        await shot(`${tag}-editor-look`);
      }
    }
  });
});

/** Opens a Tink's editor the way Enter does: select it, then Enter. */
async function openEditor(id: string): Promise<void> {
  await js(`document.getElementById("studio-popover").classList.contains("open") && document.getElementById("studio-cancel").click()`);
  await sleep(200);
  const at = await js<Pt>(`(() => { const r = document.querySelector('[data-card-id="${id}"]').getBoundingClientRect(); return [r.left + Math.min(20, r.width / 2), r.top + Math.min(20, r.height / 2)]; })()`);
  await click(at);
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await until(`document.getElementById("studio-popover").classList.contains("open")`, `the editor of ${id}`);
  await sleep(300);
}
