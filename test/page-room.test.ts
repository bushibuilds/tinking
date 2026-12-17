// Room in the app's page (dist/canvas.html, which has a size cap):
//  - zod is swapped for scripts/zod-lite.mjs in the page. The MCP SDK uses zod to tell JSON-RPC messages
//    apart and to check what a host sends: the same SDK built both ways must answer the same.
//  - the page never builds JSON Schema (zod's generator is not in it).
//  - the 3D viewer is not in the page; the server hands it over (GET /glb.js, app_get_asset "tinking:glb.js"),
//    and a 3D Tink still draws its model in a real browser.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { createTinkingMcpServer, readPageScript } from "../src/mcp/server.js";
import * as http from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { startWebServer } from "../src/mcp/web.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const LITE = path.join(ROOT, "scripts/zod-lite.mjs");

type Sdk = Record<string, any>;
/** The SDK's types.js (and the MCP Apps client's schemas) built with real zod, or with zod-lite. */
async function buildSdk(lite: boolean): Promise<Sdk> {
  const esbuild = (await import(["es", "build"].join(""))) as typeof import("esbuild");
  const plugin = {
    name: "lite",
    setup(b: import("esbuild").PluginBuild) {
      b.onResolve({ filter: /^zod(?:\/.*)?$/ }, () => ({ path: LITE }));
      b.onResolve({ filter: /^zod-to-json-schema$/ }, () => ({ path: "z2j", namespace: "stub" }));
      b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const zodToJsonSchema = () => ({});", loader: "js" }));
    },
  };
  const out = await esbuild.build({
    stdin: {
      contents: 'export * from "@modelcontextprotocol/sdk/types.js"; export { getMethodLiteral } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";',
      resolveDir: ROOT,
      loader: "js",
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
    write: false,
    logLevel: "silent",
    plugins: lite ? [plugin] : [],
  });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tk-sdk-")), "sdk.mjs");
  fs.writeFileSync(file, out.outputFiles[0].text);
  return import(file);
}

const MESSAGES: unknown[] = [
  { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "app_sync", arguments: { a: 1 } } },
  { jsonrpc: "2.0", id: "x", method: "ui/initialize", params: {} },
  { jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { content: [] } },
  { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 3 } },
  { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "ok" }], structuredContent: { a: 1 } } },
  { jsonrpc: "2.0", id: 2, result: {} },
  { jsonrpc: "2.0", id: 2, error: { code: -32601, message: "Method not found" } },
  { jsonrpc: "2.0", id: 2, error: { code: -32601, message: "x", data: { why: 1 } } },
  { jsonrpc: "2.0", id: 1, method: "x", extra: true },
  { jsonrpc: "1.0", id: 1, method: "x" },
  { jsonrpc: "2.0", id: null, method: "x" },
  { jsonrpc: "2.0", method: 7 },
  { jsonrpc: "2.0", id: 1, result: "not an object" },
  { jsonrpc: "2.0", id: 1, result: {}, error: { code: 1, message: "both" } },
  null,
  "text",
  [],
  {},
];

const RESULTS: unknown[] = [
  { content: [{ type: "text", text: "ok" }], structuredContent: { snapshot: { a: 1 } } },
  { content: [{ type: "text", text: "ok" }], isError: true },
  { structuredContent: { a: 1 } },
  { content: [{ type: "image", data: "AAAA", mimeType: "image/png" }], _meta: { x: 1 }, extra: "kept?" },
  { content: [{ type: "text" }] },
  { content: "no" },
];

describe("zod-lite, in the app's page, answers as zod does", () => {
  let real: Sdk, lite: Sdk;
  before(async () => {
    real = await buildSdk(false);
    lite = await buildSdk(true);
  });

  it("tells every JSON-RPC message apart the same way", () => {
    for (const fn of ["isJSONRPCRequest", "isJSONRPCNotification", "isJSONRPCResultResponse", "isJSONRPCErrorResponse"]) {
      for (const m of MESSAGES) assert.equal(lite[fn](m), real[fn](m), `${fn}(${JSON.stringify(m)})`);
    }
    for (const m of MESSAGES) {
      assert.equal(lite.JSONRPCMessageSchema.safeParse(m).success, real.JSONRPCMessageSchema.safeParse(m).success, JSON.stringify(m));
    }
  });

  it("checks a tool's result the same way: same yes or no, same data back", () => {
    for (const r of RESULTS) {
      const a = real.CallToolResultSchema.safeParse(r), b = lite.CallToolResultSchema.safeParse(r);
      assert.equal(b.success, a.success, JSON.stringify(r));
      if (a.success) assert.deepEqual(b.data, a.data, JSON.stringify(r));
    }
  });

  it("finds a request's method on its schema, as the SDK's handlers need", () => {
    assert.equal(lite.getMethodLiteral(lite.PingRequestSchema), "ping");
    assert.equal(lite.getMethodLiteral(lite.CancelledNotificationSchema), real.getMethodLiteral(real.CancelledNotificationSchema));
    assert.equal(lite.PingRequestSchema.shape.method.value, "ping");
  });
});

describe("the app's page carries neither zod nor the 3D viewer", () => {
  const html = fs.readFileSync(path.join(ROOT, "dist/canvas.html"), "utf8");

  it("never builds JSON Schema: zod's generator and its schema checks are not in the page", () => {
    // Strings only zod itself (or its JSON Schema generator) holds.
    for (const s of ["JSONSchemaGenerator", "draft-2020-12", "$ZodType", "Invalid input: expected", "zodToJsonSchema("]) {
      assert.equal(html.includes(s), false, `the page holds ${s}`);
    }
    // The canvas's own source never asks for JSON Schema.
    const src = fs.readdirSync(path.join(ROOT, "src/ui")).filter((f) => f.endsWith(".ts"));
    for (const f of src) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "src/ui", f), "utf8"), /toJSONSchema|zodToJsonSchema/, f);
  });

  it("the 3D viewer is out of the page and handed over by the server", () => {
    assert.equal(html.includes("WebGL2 disabled"), false, "the viewer's code is not in the page");
    const code = readPageScript("glb.js");
    assert.match(code, /var __tinkGlb=/);
    assert.match(code, /WebGL2 disabled/);
    assert.equal(readPageScript("../canvas.html"), "", "only the page's own script");
  });

  it("the 3D viewer's look comes with the viewer: the page keeps only the place a model waits in", () => {
    for (const c of ["fw-glb-canvas", "fw-glb-hud", "fw-glb-badge", "fw-glb-spin-btn"]) {
      assert.equal(html.includes(`.${c}`), false, `.${c} is not in the page's style`);
      assert.match(readPageScript("glb.js"), new RegExp(`\\.${c}\\b`), `.${c} comes with the viewer`);
    }
    assert.match(html, /\.fw-glb-stage\{/, "the place a model waits in stays");
  });
});

const BROWSER = needBrowser([
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p)), import.meta.url);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A headless browser on a debugging port of its own choosing (never one another test run is using). */
async function openBrowser(profile: string): Promise<{ proc: ChildProcess; wsUrl: string }> {
  const proc = spawn(BROWSER!, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=1280,900", "about:blank"], { stdio: "ignore" });
  const file = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n") : [];
    if (lines[1]) return { proc, wsUrl: `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}` };
  }
  proc.kill();
  throw new Error("the browser did not open its debugging port");
}

describe("a 3D Tink in the app's page, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  let tmp = "";
  let browser: ChildProcess | null = null;
  let srv: Awaited<ReturnType<typeof startWebServer>> | null = null;
  let ws: WebSocket;
  let n = 0;
  const waiting = new Map<number, (m: { result?: any; error?: { message: string } }) => void>();
  const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> =>
    new Promise((resolve, reject) => {
      const id = ++n;
      waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-glb-"));
    // A real .glb (the 3D Tink the app makes), stored as a Tink's attachment.
    const viewer = { exports: {} as any };
    new Function("module", `${readPageScript("glb.js")}; module.exports = __tinkGlb;`)(viewer);
    const glb: Uint8Array = viewer.exports.buildTinkMascotGlb();
    const store = new FieldStore(tmp);
    store.uploadAsset("three", { filename: "Tink.glb", mimeType: "model/gltf-binary", buffer: Buffer.from(glb), x: 40, y: 40 });
    process.env.TINKING_APP_HTML = path.join(ROOT, "dist/canvas.html");
    srv = await startWebServer({ dataDir: tmp, port: 0, cwd: tmp });
    const opened = await openBrowser(path.join(tmp, "profile"));
    browser = opened.proc;
    ws = new WebSocket(opened.wsUrl);
    await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)!(m);
        waiting.delete(m.id);
      }
    };
  });

  after(async () => {
    try {
      await send("Browser.close");
    } catch {
      // already gone
    }
    if (browser && browser.exitCode === null) await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
    // Still running (a busy machine): stop this test's own browser, or it keeps the test file open.
    if (browser && browser.exitCode === null) browser.kill();
    ws?.close();
    await srv?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("asks the server for the viewer when the 3D Tink is drawn, and draws the model", async () => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Page.navigate", { url: `${srv!.url}/?field=three` }, sessionId);
    const js = async (expression: string) =>
      (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.value;
    let state: { canvas: number; viewer: boolean; status: string; hud: string } | null = null;
    for (let i = 0; i < 80; i++) {
      await sleep(150);
      state = await js(`({ canvas: document.querySelectorAll(".fw-glb-canvas").length, viewer: typeof window.__tinkGlb === "object", status: [...document.querySelectorAll(".fw-glb-status")].map((e) => e.textContent).join("|"), hud: (() => { const e = document.querySelector(".fw-glb-hud"); return e ? getComputedStyle(e).position : ""; })() })`);
      if (state && state.canvas > 0 && !/Loading/.test(state.status)) break;
    }
    assert.ok(state, "the page answered");
    assert.equal(state!.viewer, true, "the viewer's script arrived and ran");
    assert.ok(state!.canvas > 0, `the 3D Tink draws its model (status: ${state!.status})`);
    assert.doesNotMatch(state!.status, /not available/);
    assert.equal(state!.hud, "absolute", "the viewer brought its own look");
    await send("Target.closeTarget", { targetId });
  });
});

// Inside an AI tool's window: the page talks to its host over postMessage, through the MCP Apps client
// running on zod-lite. A small host page answers ui/initialize and passes tools/call to the real MCP
// server in this process; the 3D viewer then comes over app_get_asset.
const HOST_PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="app" src="/canvas.html" style="width:1200px;height:800px;border:0"></iframe>
<script>
window.calls = [];
window.addEventListener("message", async (e) => {
  const m = e.data, frame = document.getElementById("app").contentWindow;
  if (!m || m.jsonrpc !== "2.0" || m.id === undefined || !m.method) return;
  const reply = (result) => frame.postMessage({ jsonrpc: "2.0", id: m.id, result }, "*");
  window.calls.push(m.method === "tools/call" ? m.params.name + ":" + (m.params.arguments.assetId || m.params.arguments.action || "") : m.method);
  if (m.method === "ui/initialize") return reply({ protocolVersion: m.params.protocolVersion, hostInfo: { name: "test host", version: "1" }, hostCapabilities: { serverTools: {} }, hostContext: { theme: "light" } });
  if (m.method === "tools/call") return reply(await (await fetch("/call", { method: "POST", body: JSON.stringify(m.params) })).json());
  reply({});
});
</script>`;

describe("a 3D Tink inside an AI tool's window, in a browser", { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" }, () => {
  let tmp = "";
  let browser: ChildProcess | null = null;
  let server: http.Server | null = null;
  let hostUrl = "";
  let client: Client;
  let ws: WebSocket;
  let n = 0;
  const waiting = new Map<number, (m: { result?: any; error?: { message: string } }) => void>();
  const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> =>
    new Promise((resolve, reject) => {
      const id = ++n;
      waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  before(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-glb-mcp-"));
    const viewer = { exports: {} as any };
    new Function("module", `${readPageScript("glb.js")}; module.exports = __tinkGlb;`)(viewer);
    const store = new FieldStore(tmp);
    store.uploadAsset("main", { filename: "Tink.glb", mimeType: "model/gltf-binary", buffer: Buffer.from(viewer.exports.buildTinkMascotGlb()), x: 40, y: 40 });
    const mcp = createTinkingMcpServer({ store, cwd: tmp });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await mcp.connect(a);
    client = new Client({ name: "test host", version: "1" }, { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } as never });
    await client.connect(b);
    const page = fs.readFileSync(path.join(ROOT, "dist/canvas.html"));
    server = http.createServer(async (req, res) => {
      if (req.url === "/canvas.html") return res.writeHead(200, { "Content-Type": "text/html" }).end(page);
      if (req.url === "/call") {
        let body = "";
        for await (const c of req) body += c;
        const out = await client.callTool(JSON.parse(body)).catch((e: Error) => ({ isError: true, content: [{ type: "text", text: e.message }] }));
        return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(out));
      }
      res.writeHead(200, { "Content-Type": "text/html" }).end(HOST_PAGE);
    });
    await new Promise<void>((resolve, reject) => server!.once("error", reject).listen(0, "127.0.0.1", () => resolve()));
    hostUrl = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}/`;
    const opened = await openBrowser(path.join(tmp, "profile"));
    browser = opened.proc;
    ws = new WebSocket(opened.wsUrl);
    await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)!(m);
        waiting.delete(m.id);
      }
    };
  });

  after(async () => {
    try {
      await send("Browser.close");
    } catch {
      // already gone
    }
    if (browser && browser.exitCode === null) await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
    // Still running (a busy machine): stop this test's own browser, or it keeps the test file open.
    if (browser && browser.exitCode === null) browser.kill();
    ws?.close();
    await client?.close();
    await new Promise((r) => (server ? server.close(r) : r(null)));
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("connects through the MCP Apps client, gets the viewer over app_get_asset, and draws the model", async () => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, sessionId);
    await send("Page.navigate", { url: hostUrl }, sessionId);
    const js = async (expression: string) =>
      (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.value;
    let state: { canvas: number; status: string; calls: string[] } | null = null;
    for (let i = 0; i < 100; i++) {
      await sleep(150);
      state = await js(`(() => { const d = document.getElementById("app").contentDocument; return d && { canvas: d.querySelectorAll(".fw-glb-canvas").length, status: [...d.querySelectorAll(".fw-glb-status")].map((e) => e.textContent).join("|"), calls: window.calls }; })()`);
      if (state && state.canvas > 0 && !/Loading/.test(state.status)) break;
    }
    assert.ok(state, "the page answered");
    assert.ok(state!.calls.includes("ui/initialize"), `the page spoke to its host (${state!.calls.join(", ")})`);
    assert.ok(state!.calls.includes("app_get_asset:tinking:glb.js"), `the viewer came over app_get_asset (${state!.calls.join(", ")})`);
    assert.ok(state!.canvas > 0, `the 3D Tink draws its model (status: ${state!.status})`);
    await send("Target.closeTarget", { targetId });
  });
});
