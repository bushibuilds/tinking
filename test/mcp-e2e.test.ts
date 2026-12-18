import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import * as zlib from "node:zlib";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { startWebServer } from "../src/mcp/web.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const binPath = path.join(repoRoot, "bin/tinking.mjs");
const stdioModUrl = pathToFileURL(
  path.join(repoRoot, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js")
).href;

describe("MCP E2E — bundled bin/tinking.mjs stdio server", () => {
  it("lists tools/resources, serves canvas MCP App (<500KB), and runs field_open -> field_batch -> field_run -> app_adopt_and_arm -> field_complete_step", async () => {
    assert.ok(fs.existsSync(binPath), `Expected bundled CLI at ${binPath}`);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-mcp-e2e-"));

    const { StdioClientTransport } = await import(stdioModUrl);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [binPath, "mcp", "--data-dir", tmpDir],
      env: {
        ...process.env,
        TINKING_APP_HTML: path.join(repoRoot, "dist/canvas.html"),
      },
    });

    const client = new Client(
      { name: "tinking-e2e-test", version: "0.5.0" },
      // This client plays the Tinking page, so it declares the MCP Apps capability.
      { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } as never }
    );

    try {
      await client.connect(transport);

      // 1. listTools
      const toolsRes = await client.listTools();
      const toolNames = toolsRes.tools.map((t) => t.name);
      for (const expected of [
        "field_open",
        "field_read",
        "field_put_card",
        "field_put_box",
        "field_wire",
        "field_batch",
        "field_run",
        "field_complete_step",
        "field_ask",
        "field_undo",
        "field_redo",
        "field_list",
        "field_duplicate",
        "field_search",
        "app_sync",
        "app_adopt_and_arm",
        "app_run_ui",
      ]) {
        assert.ok(toolNames.includes(expected), `Missing tool: ${expected}`);
      }
      // Trashing or renaming a Field needs a person: agents get no tool for it.
      for (const absent of ["field_delete", "field_rename"]) {
        assert.ok(!toolNames.includes(absent), `Agents must not have ${absent}`);
      }

      // 2. listResources & readResource
      const resourcesRes = await client.listResources();
      const canvasResource = resourcesRes.resources.find(
        (r) => r.uri === "ui://tinking/canvas.html"
      );
      assert.ok(canvasResource, "Missing ui://tinking/canvas.html resource");

      const readRes = await client.readResource({ uri: "ui://tinking/canvas.html" });
      assert.equal(readRes.contents.length, 1);
      const htmlContent = readRes.contents[0];
      assert.equal(htmlContent.mimeType, "text/html;profile=mcp-app");
      assert.ok("text" in htmlContent && typeof htmlContent.text === "string");
      const byteSize = Buffer.byteLength(htmlContent.text, "utf8");
      assert.ok(byteSize > 1000, "canvas.html should be non-trivial");
      // What a phone downloads: the page compressed with brotli at its best. Raised from 132,000 to
      // 133,000 on 2026-12-11 for the phone-touch fixes. Raised to 140,000 on 2026-12-12 for the phone's dock
      // (phone-dock.ts).
      const brotli = zlib.brotliCompressSync(Buffer.from(htmlContent.text, "utf8"), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
      assert.ok(brotli < 140_000, `canvas.html is ${brotli} bytes with brotli, over 140,000`);
      // What a phone has to read through before the app starts: the page as it is. Raised from 512 KiB
      // to 528 KiB on 2026-12-11 for the phone-touch work; the brotli line above (what a phone
      // downloads) is the one that counts. Raised to 536 KiB on 2026-12-12 with the brotli line, for the phone's
      // dock (about 16 KB of page before compression); to 537 KiB the same day for its second round
      // (long press, folded kinds, one Undo for several), still under the brotli line.
      const raw = Buffer.byteLength(htmlContent.text, "utf8");
      assert.ok(raw < 549_888, `canvas.html is ${raw} bytes, over 537 KiB`);
      assert.ok(htmlContent.text.includes("<title>Tinking"), "canvas.html must have <title>Tinking");
      assert.ok(htmlContent.text.includes("Tinking...."), 'canvas.html must contain "Tinking...."');
      const legacyBrand = "Field" + "work";
      assert.equal(
        htmlContent.text.toLowerCase().includes(legacyBrand.toLowerCase()),
        false,
        "canvas.html must not contain legacy brand strings"
      );

      // 3. field_open({}) — zero-arg launch for Antigravity Side Pane / Global Sidebar
      const openRes = await client.callTool({ name: "field_open", arguments: {} });
      assert.ok(!openRes.isError, "field_open({}) should succeed");
      assert.ok(openRes.structuredContent, "field_open should return structuredContent");
      // No demo: an empty thought opened by an AI stays empty.
      assert.equal((openRes.structuredContent as { doc: { cards: unknown[]; boxes: unknown[] } }).doc.cards.length, 0, "field_open seeds nothing");
      assert.equal((openRes.structuredContent as { doc: { cards: unknown[]; boxes: unknown[] } }).doc.boxes.length, 0, "field_open seeds no box");

      // 4. field_batch on a fresh field "e2e"
      const batchRes = await client.callTool({
        name: "field_batch",
        arguments: {
          field: "e2e",
          cards: [
            { id: "d1", text: "/data\nitem,cost\na,10\nb,25" },
            { id: "c1", text: "/compute sum cost" },
            { id: "r1", text: "/ai [role=reviewer] Confirm total cost" },
          ],
          wires: [
            { id: "w1", fromId: "d1", toId: "c1", kind: "flow" },
            { id: "w2", fromId: "c1", toId: "r1", kind: "flow" },
          ],
        },
      });
      assert.ok(!batchRes.isError, "field_batch should succeed");

      // 5. field_run before adopt -> proposals should be blocked
      const runBlocked = await client.callTool({
        name: "field_run",
        arguments: { field: "e2e" },
      });
      assert.ok(!runBlocked.isError);
      const blockedStruct = runBlocked.structuredContent as Record<string, any>;
      assert.ok(
        blockedStruct?.report?.blockedProposals?.length >= 1,
        "Agent-created actionable cards should be blocked until adopted"
      );

      // 6. app_adopt_and_arm (adopt_all)
      const adoptRes = await client.callTool({
        name: "app_adopt_and_arm",
        arguments: { action: "adopt_all", field: "e2e" },
      });
      assert.ok(!adoptRes.isError, "app_adopt_and_arm adopt_all should succeed");

      // 7. field_run after adopt -> executes d1 -> c1 (35) and pauses at r1
      const runReady = await client.callTool({
        name: "field_run",
        arguments: { field: "e2e" },
      });
      assert.ok(!runReady.isError);
      const readyStruct = runReady.structuredContent as Record<string, any>;
      assert.equal(readyStruct?.report?.outputs?.["c1"], 35);
      assert.equal(readyStruct?.report?.pendingAgentSteps?.length, 1);
      assert.equal(readyStruct?.report?.pendingAgentSteps?.[0]?.cardId, "r1");

      // 8. field_complete_step for r1
      const completeRes = await client.callTool({
        name: "field_complete_step",
        arguments: {
          field: "e2e",
          cardId: "r1",
          output: "Confirmed: total cost is 35",
          actor: "reviewer",
        },
      });
      assert.ok(!completeRes.isError, "field_complete_step should succeed");
      const completeStruct = completeRes.structuredContent as Record<string, any>;
      assert.equal(completeStruct?.report?.pendingAgentSteps?.length ?? 0, 0);
    } finally {
      await client.close().catch(() => {});
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("serves standalone web canvas on ephemeral port: 0 and handles /api/sync + /api/run", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-web-e2e-"));
    process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
    const srv = await startWebServer({ dataDir: tmpDir, port: 0, cwd: tmpDir });
    try {
      assert.ok(srv.port > 0);
      assert.ok(srv.url.startsWith("http://127.0.0.1:"));

      const htmlRes = await fetch(srv.url);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.ok(html.includes("<!DOCTYPE html>") || html.includes("<html"));

      const syncRes = await fetch(`${srv.url}/api/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "put_card",
          field: "webtest",
          card: { id: "w1", text: "/compute calc 21 * 2" },
        }),
      });
      assert.equal(syncRes.status, 200);

      const runRes = await fetch(`${srv.url}/api/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field: "webtest" }),
      });
      assert.equal(runRes.status, 200);
      const runJson = (await runRes.json()) as Record<string, any>;
      assert.equal(runJson?.report?.outputs?.["w1"], 42);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("the stdio server ends when its harness closes it", () => {
  it("drops the queued videos, stops the running one, writes nothing more and exits within 2 seconds", { timeout: 30_000 }, async () => {
    assert.ok(fs.existsSync(binPath), `Expected bundled CLI at ${binPath}`);
    const { spawn } = await import("node:child_process");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-mcp-stdio-close-"));
    const home = path.join(tmpDir, "home");
    fs.mkdirSync(home);
    // No outside request: the server's name lookup and fetch are replaced; every video takes 20 s,
    // and gives up as a real fetch does when its request is given up on.
    const stub = path.join(tmpDir, "stub-net.mjs");
    fs.writeFileSync(
      stub,
      `import dns from "node:dns";
dns.promises.lookup = async () => [{ address: "93.184.216.34", family: 4 }];
globalThis.fetch = async (input, init) => {
  const u = new URL(String(input instanceof Request ? input.url : input));
  if (u.hostname === "cdn.syndication.twimg.com") {
    const id = u.searchParams.get("id");
    return new Response(JSON.stringify({ text: "post " + id, user: { name: "A", screen_name: "a" }, mediaDetails: [{ type: "video", media_url_https: "https://pbs.twimg.com/media/" + id + ".jpg", video_info: { variants: [{ bitrate: 800000, content_type: "video/mp4", url: "https://video.twimg.com/v/" + id + ".mp4" }] } }] }), { headers: { "content-type": "application/json" } });
  }
  if (u.hostname === "pbs.twimg.com") return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1]), { headers: { "content-type": "image/jpeg" } });
  if (u.hostname === "video.twimg.com") {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve(new Response(new Uint8Array(64), { headers: { "content-type": "video/mp4" } })), 20000);
      init?.signal?.addEventListener("abort", () => { clearTimeout(t); reject(init.signal.reason); });
    });
  }
  return new Response("", { status: 599 });
};
`,
    );
    const child = spawn(process.execPath, ["--import", pathToFileURL(stub).href, binPath, "mcp", "--data-dir", tmpDir], {
      cwd: tmpDir,
      env: { ...process.env, HOME: home, TINKING_HOME: tmpDir },
      stdio: ["pipe", "pipe", "pipe"],
    });
    try {
      let out = "";
      let err = "";
      const replies = new Map<number, { result?: { isError?: boolean }; error?: unknown }>();
      child.stdout.on("data", (d) => {
        out += d;
        let i;
        while ((i = out.indexOf("\n")) >= 0) {
          const line = out.slice(0, i);
          out = out.slice(i + 1);
          try {
            const m = JSON.parse(line);
            if (m.id) replies.set(m.id, m);
          } catch {
            // not a message
          }
        }
      });
      child.stderr.on("data", (d) => (err += d));
      const exited = new Promise<{ code: number | null; at: number }>((r) => child.on("exit", (code) => r({ code, at: Date.now() })));
      const send = (m: unknown) => child.stdin.write(JSON.stringify(m) + "\n");
      const reply = async (id: number) => {
        const t0 = Date.now();
        while (!replies.has(id)) {
          if (Date.now() - t0 > 15_000) throw new Error(`no reply to ${id}: ${err.slice(0, 300)}`);
          await new Promise((r) => setTimeout(r, 10));
        }
        return replies.get(id)!;
      };
      send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
      await reply(1);
      send({ jsonrpc: "2.0", method: "notifications/initialized" });
      for (let i = 0; i < 6; i++) {
        send({ jsonrpc: "2.0", id: 10 + i, method: "tools/call", params: { name: "field_add_link", arguments: { field: "main", url: `https://x.com/a/status/${7000 + i}` } } });
        const r = await reply(10 + i);
        assert.ok(!r.error && !r.result?.isError, JSON.stringify(r).slice(0, 300));
      }
      const closedAt = Date.now();
      child.stdin.end();
      const { code, at } = await Promise.race([
        exited,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("still running 10 s after its input ended")), 10_000)),
      ]);
      const seconds = (at - closedAt) / 1000;
      console.log(`# the stdio server ended ${seconds.toFixed(2)} s after its input ended (code ${code})`);
      assert.equal(code, 0, err.slice(0, 300));
      assert.ok(seconds < 2, `ended after ${seconds} s`);
      const assets = fs.existsSync(path.join(tmpDir, "assets")) ? fs.readdirSync(path.join(tmpDir, "assets")) : [];
      assert.deepEqual(assets.filter((n) => n.endsWith(".mp4") || n.endsWith(".tmp")), []);
      const fields = fs.readdirSync(path.join(tmpDir, "fields"));
      assert.deepEqual(fields.filter((n) => n.endsWith(".tmp")), []);
      const doc = JSON.parse(fs.readFileSync(path.join(tmpDir, "fields", fields.find((n) => n.endsWith(".field.json"))!), "utf8"));
      const posts = doc.cards.filter((c: { meta?: { unfurls?: Record<string, { previewAssetId?: string }> } }) => Object.values(c.meta?.unfurls ?? {})[0]?.previewAssetId);
      assert.equal(posts.length, 6, "every post keeps its picture");
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
