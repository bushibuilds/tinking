// Publishing from the local app, in a real (headless) browser: the Field menu rows, the Publish
// dialog's words, what is sent, the states after, Take down, and a phone-width window.
// The app runs on the real local server; a small server in front of it fakes the four cloud doors.
// Needs a Chromium-family browser (TINKING_TEST_BROWSER, Brave, Chrome or Chromium); skipped without one.
// PUB_PROOF_DIR=<folder> also saves screenshots and the drawn preview picture there.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { startWebServer, type WebServerHandle } from "../src/mcp/web.js";
import { fieldPictureSvg } from "../src/engine/picture.js";
import { fieldHeadline } from "../src/engine/headline.js";
import { FieldStore, storeAssetBuffer } from "../src/engine/index.js";
import type { PublishReport } from "../src/engine/published.js";
import { needBrowser } from "./support/loud-skip.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const PROXY_PORT = Number(process.env.PUBLISH_PORT) || 7461;
const APP_PORT = PROXY_PORT + 1;
const CDP_PORT = PROXY_PORT + 2;
const proofDir = process.env.PUB_PROOF_DIR || "";

const browserPath = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);

const XSS = `"><img src=x onerror="window.__pwned=1">`;
const files = (n: number, each: number) =>
  Array.from({ length: n }, (_, i) => ({ assetId: `a${i}`, name: `f${i}.png`, mimeType: "image/png", sizeBytes: each }));

const BIG: PublishReport = {
  tinks: 8, wires: 6, boxes: 1, docBytes: 6100,
  files: files(11, 6_200_000 / 11), fileBytes: 6_200_000,
  tables: 2, chats: 1, commandOutputsLeftOut: 2, derivedOutputsLeftOut: 0,
  warnings: [
    { cardId: "c1", first: "Notes from /\u0055sers/alex/Desktop/plan.md and the rest of this very long first line", kind: "path" },
    { cardId: "c2", first: XSS, kind: "path" },
    { cardId: "c3", first: "OPENAI_KEY=sk-abcdefghijklmnopqrstuv", kind: "key" },
  ],
};
const SMALL: PublishReport = {
  tinks: 1, wires: 1, boxes: 0, docBytes: 900,
  files: files(1, 2000), fileBytes: 2000,
  tables: 1, chats: 2, commandOutputsLeftOut: 1, derivedOutputsLeftOut: 0,
  warnings: [
    { cardId: "p1", first: "/home/ann/notes", kind: "path" },
    ...Array.from({ length: 8 }, (_, i) => ({ cardId: `k${i}`, first: `token: abcdefghijklmnop${i}`, kind: "key" as const })),
  ],
};

// A Field nobody named: it goes up under its first heading, which the picture shows as its title.
const FIXTURE = {
  published: 1, name: "main",
  cards: [
    { id: "a", x: 0, y: 0, w: 260, h: 120, text: "# A plan\nfirst line\nsecond line", color: "butter", boxId: null },
    { id: "b", x: 340, y: 40, w: 240, h: 100, text: "next step\nmore words here", color: "sky", boxId: null },
    { id: "c", x: 120, y: 220, w: 260, h: 140, text: "a note", color: "sage", boxId: null },
  ],
  boxes: [], wires: [{ id: "w1", fromId: "a", toId: "b", kind: "flow" }, { id: "w2", fromId: "a", toId: "c", kind: "flow" }],
};
const SVG = fieldPictureSvg(FIXTURE as never);
const TITLE = fieldHeadline(FIXTURE as never).title;

interface Call { method: string; path: string; body: Record<string, unknown> | null }
/** Every path the front server was asked for, in order. */
const served: string[] = [];
let servedAtLoad = 0;
const scriptLoads = (from = 0) => served.slice(from).filter((p) => p === "/publish.js").length;
const fake = {
  configured: false, published: false, listed: false, changed: false,
  fail413: false, delayMs: 0, report: BIG, url: "https://tinking.app/@tink/main",
  calls: [] as Call[],
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function cloudDoor(req: http.IncomingMessage, res: http.ServerResponse, u: URL): Promise<void> {
  const raw = req.method === "POST" ? await readBody(req) : "";
  const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  fake.calls.push({ method: req.method ?? "GET", path: u.pathname + u.search, body });
  if (u.pathname === "/api/cloud") {
    if (!fake.configured) return json(res, 200, { configured: false });
    return json(res, 200, {
      configured: true, handle: "tink",
      ...(fake.published ? { link: { url: fake.url, listed: fake.listed, publishedAt: "2026-12-10T10:00:00Z", changed: fake.changed } } : {}),
    });
  }
  if (u.pathname === "/api/cloud/preview") return json(res, 200, { url: fake.url, report: fake.report, picture: SVG, title: TITLE });
  if (u.pathname === "/api/cloud/publish") {
    if (fake.delayMs) await sleep(fake.delayMs);
    if (fake.fail413) return json(res, 413, { error: "This Field is over 2 MB. Make it smaller and try again." });
    fake.published = true;
    fake.listed = body?.listed === true;
    fake.changed = false;
    return json(res, 200, { url: fake.url });
  }
  if (u.pathname === "/api/cloud/unpublish") {
    fake.published = false;
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: "Not found" });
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
async function until<T>(expression: string, what: string, ms = 6000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await js<T>(expression);
    if (v) return v;
    if (Date.now() - t0 > ms) {
      const state = await js<string>("[...document.querySelectorAll('dialog')].map(d => d.className + (d.open ? ' open' : '')).join(', ') + ' | focus: ' + (document.activeElement?.outerHTML || '').slice(0, 120) + ' | toast: ' + document.getElementById('toast')?.textContent");
      throw new Error(`Timed out waiting for ${what} (${state})`);
    }
    await sleep(40);
  }
}
let pageTarget = "";
/** Some browsers open a page of their own now and then (Brave: About); close it, keep ours in front. */
async function front(): Promise<void> {
  const { targetInfos } = (await cdp("Target.getTargets")) as { targetInfos: Array<{ targetId: string; type: string }> };
  for (const t of targetInfos) if (t.type === "page" && t.targetId !== pageTarget) await cdp("Target.closeTarget", { targetId: t.targetId });
  await cdp("Page.bringToFront");
}
async function key(k: "Escape" | "Enter" | "Tab"): Promise<void> {
  await front();
  const code = { Escape: 27, Enter: 13, Tab: 9 }[k];
  const base = { key: k, code: k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" ? { text: "\r" } : {}) });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}
async function shot(name: string): Promise<void> {
  if (!proofDir) return;
  await front();
  await sleep(250);
  const r = (await cdp("Page.captureScreenshot", { format: "png" })) as { data: string };
  fs.writeFileSync(path.join(proofDir, name), Buffer.from(r.data, "base64"));
}
async function viewport(width: number, height: number, mobile = false): Promise<void> {
  await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
}

/** Loads the app and waits until it has asked the cloud door once (the Field has opened). */
async function load(): Promise<void> {
  await front();
  const before = fake.calls.filter((c) => c.path.startsWith("/api/cloud?")).length;
  servedAtLoad = served.length;
  await cdp("Page.navigate", { url: `http://127.0.0.1:${PROXY_PORT}/` });
  const t0 = Date.now();
  while (fake.calls.filter((c) => c.path.startsWith("/api/cloud?")).length <= before) {
    if (Date.now() - t0 > 15000) throw new Error("The app never asked /api/cloud");
    await sleep(50);
  }
  await until("!!document.getElementById('btn-field')", "the Field button");
  await sleep(150);
}

async function openMenu(): Promise<string[]> {
  await front();
  await js("document.querySelector('.menu') || document.getElementById('btn-field').click()");
  await until("!!document.querySelector('.menu')", "the Field menu");
  await sleep(120); // the background re-read lands; rows redraw if it differs
  return js<string[]>("[...document.querySelectorAll('.menu .publish-rows-menu .menu-row')].map(b => b.textContent)");
}
async function closeMenu(): Promise<void> {
  await js("document.querySelector('.menu') && document.getElementById('btn-field').click()");
  await until("!document.querySelector('.menu')", "the menu to close");
}
async function clickRow(label: string): Promise<void> {
  const rows = await js<string[]>("[...document.querySelectorAll('.menu .menu-row')].map(b => b.textContent)");
  assert.ok(rows.includes(label), `no row "${label}" in the menu: ${JSON.stringify(rows)}`);
  await js(`[...document.querySelectorAll('.menu .menu-row')].find(b => b.textContent === ${JSON.stringify(label)}).click()`);
}

interface DialogText {
  title: string; message: string; link: string;
  up: Array<[string, string]>; stays: string[]; warn: string[][];
  check: string; checked: boolean; small: string; buttons: string[]; error: string | null;
}
const readDialog = () => js<DialogText>(`(() => {
  const d = document.querySelector('dialog.publish-dialog');
  const secs = [...d.querySelectorAll('.dialog-section')];
  const rows = (s) => [...s.querySelectorAll('.publish-row')].map(r => [...r.children].map(c => c.textContent));
  const err = d.querySelector('.publish-error');
  return {
    title: d.querySelector('.dialog-head').textContent,
    message: d.querySelector('.dialog-message').textContent,
    link: d.querySelector('.publish-link').value,
    up: rows(secs[1]).map(r => [r[0], r[1] ?? '']),
    stays: rows(secs[2]).map(r => r[0]),
    warn: [...d.querySelectorAll('.publish-warn')].map(w => [...w.children].map(c => c.textContent)),
    check: d.querySelector('.publish-check').textContent,
    checked: d.querySelector('.publish-check input').checked,
    small: d.querySelector('.publish-small').textContent,
    buttons: [...d.querySelectorAll('.dialog-actions button')].map(b => b.textContent),
    error: err && !err.hidden ? err.textContent : null,
  };
})()`);

describe("Publishing from the local app (browser)", { skip: browserPath ? false : "no Chromium-family browser found" }, () => {
  let app: WebServerHandle;
  let proxy: http.Server;
  let tmp: string;

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-publish-"));
    if (proofDir) fs.mkdirSync(proofDir, { recursive: true });
    process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
    app = await startWebServer({ dataDir: path.join(tmp, "data"), port: APP_PORT, cwd: tmp });
    proxy = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      served.push(u.pathname);
      if (u.pathname === "/publish.js") {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        res.end(fs.readFileSync(path.join(repoRoot, "dist/publish.js")));
        return;
      }
      if (u.pathname === "/api/cloud" || u.pathname.startsWith("/api/cloud/")) {
        void cloudDoor(req, res, u);
        return;
      }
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
      "--window-size=1440,900", "--no-first-run", "--no-default-browser-check", "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank",
    ], { stdio: "ignore" });
    let tabs: Array<{ type: string; webSocketDebuggerUrl: string }> | null = null;
    for (let i = 0; i < 60 && !tabs; i++) {
      await sleep(250);
      tabs = await fetch(`http://127.0.0.1:${CDP_PORT}/json`).then((r) => r.json() as Promise<typeof tabs>).catch(() => null);
    }
    const page = tabs!.find((t) => t.type === "page")! as { type: string; webSocketDebuggerUrl: string; id?: string };
    pageTarget = page.id ?? "";
    ws = new WebSocket(page.webSocketDebuggerUrl);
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
    await viewport(1440, 900);
    await cdp("Browser.grantPermissions", { origin: `http://127.0.0.1:${PROXY_PORT}`, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] }).catch(() => {});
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

  it("shows no publishing rows when the service is not configured", async () => {
    await load();
    assert.deepEqual(await openMenu(), []);
    assert.equal(await js("document.querySelector('.menu').textContent.includes('Publish')"), false);
    await closeMenu();
    await sleep(400);
    assert.equal(scriptLoads(), 0, "the page asked for /publish.js while not configured");
    assert.equal(await js("!!window.__tinkingPublish || !!document.getElementById('publish-css')"), false);
  });

  it("shows Publish… when configured, and the dialog says exactly what goes up", async () => {
    fake.configured = true;
    await load();
    await until("!!window.__tinkingPublish", "/publish.js to load");
    assert.equal(scriptLoads(servedAtLoad), 1);
    assert.deepEqual(await openMenu(), ["Publish…"]);
    // A Field kept on this computer: one line, beside Publish, about keeping it in the cloud instead.
    assert.deepEqual(await js("[...document.querySelectorAll('.menu .publish-cloud')].map(a => [a.textContent, a.getAttribute('href'), a.target])"),
      [["Sign in to keep this thought in the cloud", "https://tinking.app/signin", "_blank"]]);
    await shot("menu-publish.png");
    await clickRow("Publish…");
    await until("!!document.querySelector('dialog.publish-dialog[open]')", "the Publish dialog");
    assert.ok(fake.calls.some((c) => c.path === "/api/cloud/preview" && c.body?.field === "main"));
    const d = await readDialog();
    assert.equal(d.title, "Publish this thought");
    assert.equal(d.message, "Anyone with the link can look at it. They cannot change yours, and nothing in it can run for them.");
    assert.equal(d.link, "tinking.app/@tink/main");
    assert.deepEqual(d.up, [
      ["8 Tinks and 6 wires, as they look now", "6 KB"],
      ["11 pictures and files", "6.2 MB"],
      ["2 tables, with their last results", ""],
      ["1 chat, with its messages", ""],
    ]);
    assert.deepEqual(d.stays, ["Run history, costs and AI sessions", "What 2 command Tinks printed", "Everything else"]);
    assert.deepEqual(d.warn, [
      ["2 Tinks name a folder on your computer", "Notes from /\u0055sers/alex/Desktop/plan.md and the rest of this…", XSS],
      ["1 Tink holds something that looks like a key", "OPENAI_KEY=sk-abcdefghijklmnopqrstuv"],
    ]);
    assert.equal(d.check, "Also show it in the Collective");
    assert.equal(d.checked, false);
    assert.equal(d.small, "You can update it or take it down at any time from the menu.");
    assert.deepEqual(d.buttons, ["Publish", "Cancel"]);
    assert.equal(await js("typeof window.__pwned"), "undefined");
    assert.equal(await js("document.querySelectorAll('dialog.publish-dialog img').length"), 0);
    // Keyboard: focus starts on Publish; the Tab order is the link, the checkbox, Publish, Cancel.
    assert.equal(await js("document.activeElement.textContent"), "Publish");
    assert.deepEqual(
      await js("[...document.querySelectorAll('dialog.publish-dialog input, dialog.publish-dialog button')].filter(e => e.tabIndex >= 0).map(e => e.type === 'checkbox' ? 'checkbox' : e.textContent || 'link')"),
      ["link", "checkbox", "Publish", "Cancel"],
    );
    // Right-aligned sizes: each size ends at its row's right edge.
    assert.equal(await js("[...document.querySelectorAll('.publish-size')].every(s => Math.abs(s.getBoundingClientRect().right - s.parentElement.getBoundingClientRect().right) < 1)"), true);
    assert.equal(await js("Math.round(document.querySelector('dialog.publish-dialog').getBoundingClientRect().width)"), 460);
    await shot("dialog.png");
  });

  it("a 413 shows the door's sentence in the dialog and gives the button back", async () => {
    fake.fail413 = true;
    fake.delayMs = 400;
    await key("Enter");
    await until("document.querySelector('dialog.publish-dialog .btn.primary').textContent === 'Publishing…'", "the sending state", 2000);
    assert.equal(await js("document.querySelector('dialog.publish-dialog .btn.primary').disabled"), true);
    // Before the door is asked, the preview is drawn and encoded with canvas.toBlob, which Chromium runs in idle
    // time: on a busy machine it waits for its fallback timers (about 1 s to start, 5 s to finish), so the
    // answer can take more than 6 s to come. That was the flake; the wait now covers it.
    await until("!!document.querySelector('.publish-error:not([hidden])')", "the error line", 20000);
    const d = await readDialog();
    assert.equal(d.error, "This Field is over 2 MB. Make it smaller and try again.");
    assert.deepEqual(d.buttons, ["Publish", "Cancel"]);
    assert.equal(await js("document.querySelector('dialog.publish-dialog .btn.primary').disabled"), false);
    assert.equal(await js("getComputedStyle(document.querySelector('.publish-error')).backgroundColor"), "rgb(48, 33, 27)", "the peach wash of the dark void (nothing chosen)");
  });

  it("Publish sends the Field, listed, and a PNG under 600 KB, then shows Published.", async () => {
    fake.fail413 = false;
    fake.delayMs = 500;
    const n = fake.calls.length;
    await key("Enter");
    await until("document.querySelector('dialog.publish-dialog .btn.primary')?.textContent === 'Publishing…'", "the sending state", 3000);
    assert.equal(await js("document.querySelector('dialog.publish-dialog .btn.primary').disabled"), true);
    await until("document.querySelector('.publish-done')?.textContent === 'Published.'", "the Published. state", 20000);
    const sent = fake.calls.slice(n).find((c) => c.path === "/api/cloud/publish")!;
    assert.equal(sent.body?.field, "main");
    assert.equal(sent.body?.listed, false);
    const png = Buffer.from(String(sent.body?.picturePng), "base64");
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.ok(png.length > 1000 && png.length < 600_000, `PNG is ${png.length} bytes`);
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    if (proofDir) fs.writeFileSync(path.join(proofDir, "preview.png"), png);
    assert.deepEqual(await js("[...document.querySelectorAll('dialog.publish-dialog .dialog-actions button')].map(b => b.textContent)"), ["Copy link", "Open", "Done"]);
    assert.equal(await js("document.querySelector('dialog.publish-dialog .publish-link').value"), "tinking.app/@tink/main");
    assert.equal(await js("document.activeElement.textContent"), "Copy link");
    await shot("published.png");
    await js("document.activeElement.click()");
    await until("document.getElementById('toast').textContent === 'Link copied'", "the Link copied toast");
    await js("[...document.querySelectorAll('dialog.publish-dialog button')].find(b => b.textContent === 'Done').click()");
    await until("!document.querySelector('dialog.publish-dialog')", "the dialog to close");
  });

  it("after publishing the menu has Copy link, Update the link…, Take down", async () => {
    fake.delayMs = 0;
    assert.deepEqual(await openMenu(), ["Copy link", "Update the link…", "Take down"]);
    assert.equal(await js("!!document.querySelector('.menu .publish-dot')"), false);
    await shot("menu-published.png");
    await clickRow("Copy link");
    await until("document.getElementById('toast').textContent === 'Link copied'", "the Link copied toast");
  });

  it("a Field changed since publishing shows the dot; the update dialog starts as published; Escape closes it", async () => {
    fake.changed = true;
    fake.listed = true;
    await load();
    assert.deepEqual(await openMenu(), ["Copy link", "Update the link…", "Take down"]);
    assert.equal(await js("!!document.querySelector('.menu .menu-row .publish-dot')"), true);
    assert.equal(await js("[...document.querySelectorAll('.menu .menu-row')].find(b => b.querySelector('.publish-dot')).textContent"), "Update the link…");
    assert.equal(await js("getComputedStyle(document.querySelector('.publish-dot')).backgroundColor"), "rgb(96, 165, 250)", "the accent of the dark void (nothing chosen)");
    await shot("menu-changed.png");
    await clickRow("Update the link…");
    await until("!!document.querySelector('dialog.publish-dialog[open]')", "the update dialog");
    const d = await readDialog();
    assert.equal(d.title, "Update the link");
    assert.deepEqual(d.buttons, ["Update", "Cancel"]);
    assert.equal(d.checked, true);
    await key("Escape");
    await until("!document.querySelector('dialog.publish-dialog')", "Escape to close the dialog");
  });

  it("Update sends and says Updated.", async () => {
    fake.delayMs = 400;
    await openMenu();
    await clickRow("Update the link…");
    await until("!!document.querySelector('dialog.publish-dialog[open]')", "the update dialog");
    await key("Enter");
    await until("document.querySelector('dialog.publish-dialog .btn.primary')?.textContent === 'Updating…'", "Updating…", 3000);
    await until("document.querySelector('.publish-done')?.textContent === 'Updated.'", "Updated.", 20000);
    const last = fake.calls.filter((c) => c.path === "/api/cloud/publish").at(-1)!;
    assert.equal(last.body?.listed, true);
    await key("Escape");
    await until("!document.querySelector('dialog.publish-dialog')", "the dialog to close");
    fake.delayMs = 0;
  });

  it("Take down asks first with the contract's words, then calls the door", async () => {
    await openMenu();
    await clickRow("Take down");
    await until("!!document.querySelector('dialog.ask-dialog[open]')", "the confirm");
    const c = await js<{ title: string; message: string; buttons: string[] }>(`(() => {
      const d = document.querySelector('dialog.ask-dialog');
      return { title: d.querySelector('.dialog-head').textContent, message: d.querySelector('.dialog-message').textContent,
        buttons: [...d.querySelectorAll('.dialog-actions button')].map(b => b.textContent) };
    })()`);
    assert.deepEqual(c, { title: "Take this thought down?", message: "The link stops working at once.", buttons: ["Take it down", "Cancel"] });
    const n = fake.calls.length;
    await js("document.querySelector('dialog.ask-dialog .btn.danger-solid').click()");
    await until("document.getElementById('toast').textContent === 'Taken down.'", "the Taken down. toast");
    assert.deepEqual(fake.calls.slice(n).find((c2) => c2.path === "/api/cloud/unpublish")?.body, { field: "main" });
    assert.deepEqual(await openMenu(), ["Publish…"]);
    await closeMenu();
  });

  it("loads /publish.js once however many Fields are opened", async () => {
    // R3: a thought is shown by its anchor Tink's face, so each gets a first Tink with its words.
    for (const to of ["Second", "Third"]) {
      const sync = (body: unknown) => fetch(`http://127.0.0.1:${APP_PORT}/api/sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const r = await sync({ action: "create_field", field: "main", to });
      assert.equal(r.status, 200);
      const id = ((await r.json()) as { field?: string; doc?: { name?: string } }).field ?? to.toLowerCase();
      assert.equal((await sync({ action: "put_card", field: id, card: { text: to } })).status, 200);
    }
    await load();
    await until("!!window.__tinkingPublish", "/publish.js to load");
    const asked = fake.calls.length;
    for (const title of ["Second", "Third", "Second", "Third"]) {
      await openMenu();
      await clickRow(title);
      await until(`document.getElementById('btn-field').textContent.includes(${JSON.stringify(title)})`, `the Field ${title} to open`);
      await sleep(250);
      assert.deepEqual(await openMenu(), ["Publish…"], `rows in ${title}`);
      await closeMenu();
    }
    assert.ok(fake.calls.slice(asked).filter((c) => c.path.startsWith("/api/cloud?")).length >= 4, "each Field opened asks the door");
    assert.equal(scriptLoads(servedAtLoad), 1);
    assert.equal(await js("document.querySelectorAll('#publish-css').length"), 1);
  });

  it("singulars, five warnings then 'and 3 more', and another service's host", async () => {
    fake.report = SMALL;
    fake.url = "http://127.0.0.1:8787/@tink/main";
    await openMenu();
    await clickRow("Publish…");
    await until("!!document.querySelector('dialog.publish-dialog[open]')", "the dialog");
    const d = await readDialog();
    assert.equal(d.link, "127.0.0.1:8787/@tink/main");
    assert.deepEqual(d.up, [
      ["1 Tink and 1 wire, as they look now", "900 B"],
      ["1 picture or file", "2 KB"],
      ["1 table, with its last results", ""],
      ["2 chats, with their messages", ""],
    ]);
    assert.deepEqual(d.stays, ["Run history, costs and AI sessions", "What 1 command Tink printed", "Everything else"]);
    assert.deepEqual(d.warn[0], ["1 Tink names a folder on your computer", "/home/ann/notes"]);
    assert.equal(d.warn[1][0], "8 Tinks hold something that looks like a key");
    assert.equal(d.warn[1].length, 7);
    assert.equal(d.warn[1][6], "and 3 more");
    assert.equal(d.check, "Also show it in the Collective");
    await key("Escape");
    await until("!document.querySelector('dialog.publish-dialog')", "the dialog to close");
  });

  it("fits a phone-width window: no sideways scroll at 390 px, and the dialog scrolls", async () => {
    fake.report = BIG;
    fake.url = "https://tinking.app/@tink/main";
    await viewport(390, 844, true);
    await load();
    await openMenu();
    await clickRow("Publish…");
    await until("!!document.querySelector('dialog.publish-dialog[open]')", "the dialog");
    const m = await js<{ docW: number; dlgW: number; dlgSW: number; dlgH: number; dlgSH: number; vh: number; left: number; right: number }>(`(() => {
      const d = document.querySelector('dialog.publish-dialog'); const r = d.getBoundingClientRect();
      return { docW: document.documentElement.scrollWidth, dlgW: d.clientWidth, dlgSW: d.scrollWidth, dlgH: r.height, dlgSH: d.scrollHeight, vh: innerHeight, left: r.left, right: r.right };
    })()`);
    assert.ok(m.docW <= 390, `page is ${m.docW} px wide`);
    assert.ok(m.dlgSW <= m.dlgW, `dialog content ${m.dlgSW} px in ${m.dlgW} px`);
    assert.ok(m.left >= 8 && m.right <= 382, `dialog from ${m.left} to ${m.right}`);
    assert.ok(m.dlgH <= m.vh, `dialog ${m.dlgH} px in a ${m.vh} px window`);
    assert.equal(await js("getComputedStyle(document.querySelector('dialog.publish-dialog')).overflowY"), "auto");
    await shot("dialog-390.png");
    await key("Escape");
    await viewport(1440, 900);
  });

  it("a post plays its saved video, keeps it through a redraw, and the action bar offers Autoplay", async () => {
    // Nothing leaves this computer: every request not to the local servers is refused.
    const refused: string[] = [];
    const onPaused = (m: MessageEvent) => {
      const d = JSON.parse(String(m.data)) as { method?: string; params?: { requestId: string; request: { url: string } } };
      if (d.method !== "Fetch.requestPaused" || !d.params) return;
      const u = d.params.request.url;
      if (u.startsWith("http://127.0.0.1:")) void cdp("Fetch.continueRequest", { requestId: d.params.requestId });
      else {
        refused.push(u);
        void cdp("Fetch.failRequest", { requestId: d.params.requestId, errorReason: "BlockedByClient" });
      }
    };
    ws.addEventListener("message", onPaused);
    await cdp("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    try {
      const dataDir = path.join(tmp, "data");
      const store = new FieldStore(dataDir);
      const mp4 = storeAssetBuffer(dataDir, "x-1.mp4", "video/mp4", Buffer.alloc(4096, 0x42));
      const gif = storeAssetBuffer(dataDir, "x-3.mp4", "video/mp4", Buffer.alloc(4096, 0x43));
      const pic = storeAssetBuffer(dataDir, "thumb.jpg", "image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]));
      const upload = storeAssetBuffer(dataDir, "clip.mp4", "video/mp4", Buffer.alloc(4096, 0x44));
      const post = (n: number, extra: Record<string, unknown>) => ({
        [`https://x.com/a/status/${n}`]: {
          url: `https://x.com/a/status/${n}`, domain: "x.com", kind: "social", title: "A on X", previewAssetId: pic.assetId,
          social: { platform: "x", authorName: "A", authorHandle: "@a", text: `post ${n}`, ...extra }, fetchedAt: "2026-12-11T10:00:00Z",
        },
      });
      const put = (text: string, x: number, y: number, meta: Record<string, unknown> = {}) =>
        store.putCard("video", { text, x, y, author: "user", meta: meta as never }).id;
      const ids = {
        vid: put("a post", 60, 140, { unfurls: post(1, { videoAssetId: mp4.assetId }) }),
        gif: put("a gif", 460, 140, { unfurls: post(3, { videoAssetId: gif.assetId, isGif: true }) }),
        pic: put("a picture", 860, 140, { unfurls: post(4, {}) }),
        upload: put(`a clip\n[[file:assets/${upload.assetId}]]`, 60, 600, { attachments: [upload] }),
        yt: put("https://www.youtube.com/watch?v=dQw4w9WgXcQ", 460, 600),
        note: put("just a note", 860, 600),
      };

      await viewport(1440, 900);
      await front();
      await cdp("Page.navigate", { url: `http://127.0.0.1:${PROXY_PORT}/?field=video` });
      await until(`!!document.querySelector('[data-card-id="${ids.note}"]')`, "the video Field");
      await sleep(300);

      const sel = (id: string) => `document.querySelector('[data-card-id="${id}"]')`;
      const look = (id: string) => js<null | { n: number; poster: boolean; controls: boolean; muted: boolean; loop: boolean; autoplay: boolean; img: number }>(`(() => {
        const el = ${sel(id)}; if (!el) return null;
        const v = el.querySelectorAll('video');
        const one = v[0];
        return one
          ? { n: v.length, poster: !!one.poster, controls: one.controls, muted: one.muted, loop: one.loop, autoplay: one.autoplay, img: el.querySelectorAll('img.fw-social-media').length }
          : { n: 0, poster: false, controls: false, muted: false, loop: false, autoplay: false, img: el.querySelectorAll('img.fw-social-media').length };
      })()`);

      assert.deepEqual(await look(ids.vid), { n: 1, poster: true, controls: true, muted: false, loop: false, autoplay: false, img: 0 });
      assert.deepEqual(await look(ids.gif), { n: 1, poster: true, controls: false, muted: true, loop: true, autoplay: true, img: 0 });
      assert.deepEqual(await look(ids.pic), { n: 0, poster: false, controls: false, muted: false, loop: false, autoplay: false, img: 1 });
      assert.equal(await js(`${sel(ids.vid)}.querySelector('video').parentElement.classList.contains('fw-social-card')`), true);
      assert.equal(await js("document.querySelectorAll('.fw-video-mute-pill, .fw-autoplay-btn, .fw-social-video-wrap').length"), 0);

      /** Presses a Tink where nothing inside it answers the press, the way a person selects it. */
      const select = async (id: string) => {
        const pt = await js<[number, number]>(`(() => {
          const el = ${sel(id)};
          const spot = el.querySelector('.card-head, .fw-video-grip-left, .fw-social-head') || el;
          const r = spot.getBoundingClientRect();
          return [r.left + Math.min(24, r.width / 3), r.top + Math.min(10, r.height / 2)];
        })()`);
        await front();
        for (const type of ["mousePressed", "mouseReleased"]) {
          await cdp("Input.dispatchMouseEvent", { type, x: pt[0], y: pt[1], button: "left", clickCount: 1 });
        }
        await until(`${sel(id)}?.classList.contains('selected')`, `Tink ${id} to be selected`);
        await sleep(80);
      };
      // The switch is the Tink's ⋯ row (DESIGN-17 section 4: the floating bar is gone): "Autoplay" or "Stop autoplay", or none.
      // A desk's Tink: its bar's ⋯, then More ›.
      const more = `[...document.querySelectorAll('#phone-row button')].find((b) => b.textContent.trim() === '⋯')`;
      const rare = `[...document.querySelectorAll('body > .menu button')].find((b) => b.textContent.trim() === 'More ›').click()`;
      const row = `[...document.querySelectorAll('body > .menu button')].find((b) => /^(Stop autoplay|Autoplay)$/.test(b.textContent))`;
      const autoplay = () => js<string | null>(`(() => { ${more}.click(); ${rare}; const r = ${row}; const t = r ? r.textContent : null; document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return t; })()`);
      const pressAutoplay = () => js(`(() => { ${more}.click(); ${rare}; ${row}.click(); })()`);

      for (const [id, shown] of [[ids.vid, true], [ids.upload, true], [ids.gif, false], [ids.pic, false], [ids.yt, false], [ids.note, false]] as const) {
        await select(id);
        assert.equal((await autoplay()) !== null, shown, `Autoplay ${shown ? "hidden" : "shown"} on Tink ${id}`);
      }

      // A redraw that changes nothing about the video keeps the very same element.
      await js(`${sel(ids.vid)}.querySelector('video').__kept = 1`);
      await js(`${sel(ids.upload)}.querySelector('video').__kept = 1`);
      await select(ids.vid);
      assert.equal(await js(`${sel(ids.vid)}.querySelector('video').__kept`), 1);
      await select(ids.upload);
      assert.equal(await js(`${sel(ids.vid)}.querySelector('video').__kept`), 1);
      assert.equal(await js(`${sel(ids.upload)}.querySelector('video').__kept`), 1);
      assert.equal(await autoplay(), "Autoplay");

      // Switching Autoplay gives a new video that plays by itself, muted, on a loop.
      await select(ids.vid);
      await pressAutoplay();
      await until(`${sel(ids.vid)}.querySelector('video').__kept === undefined`, "the post to be redrawn");
      assert.deepEqual(await look(ids.vid), { n: 1, poster: true, controls: true, muted: true, loop: true, autoplay: true, img: 0 });
      assert.equal(await autoplay(), "Stop autoplay");
      const t0 = Date.now();
      while (new FieldStore(dataDir).load("video").cards.find((c) => c.id === ids.vid)?.meta?.videoAutoplay !== true) {
        if (Date.now() - t0 > 5000) throw new Error("the switch never reached the Field");
        await sleep(50);
      }

      await select(ids.upload);
      await pressAutoplay();
      await until(`${sel(ids.upload)}.querySelector('video').__kept === undefined`, "the clip to be redrawn");
      const clip = await js<{ src: string; muted: boolean; loop: boolean; autoplay: boolean }>(`(() => { const v = ${sel(ids.upload)}.querySelector('video'); return { src: v.getAttribute('src'), muted: v.muted, loop: v.loop, autoplay: v.autoplay }; })()`);
      assert.equal(clip.src.includes("#t="), false);
      assert.deepEqual({ ...clip, src: "" }, { src: "", muted: true, loop: true, autoplay: true });

      for (const u of refused) assert.ok(!u.includes("video.twimg.com") && !u.includes("x.com/"), `asked ${u}`);
    } finally {
      await cdp("Fetch.disable");
      ws.removeEventListener("message", onPaused);
    }
  });
});
