// The local server answers only the app's own page on this computer. Any site open in the same
// browser can send a request to 127.0.0.1; before this guard such a page could add a command
// Tink and run it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { startWebServer } from "../src/mcp/web.js";

const FOREIGN: Array<[string, Record<string, string>]> = [
  ["another site's Origin", { "content-type": "application/json", origin: "https://evil.example" }],
  ["another port's Origin", { "content-type": "application/json", origin: "http://127.0.0.1:1" }],
  ["a cross-site fetch", { "content-type": "application/json", "sec-fetch-site": "cross-site" }],
  ["a same-site fetch from another local page", { "content-type": "application/json", "sec-fetch-site": "same-site" }],
  ["a body another page can send without asking", { "content-type": "text/plain" }],
  ["a form", { "content-type": "application/x-www-form-urlencoded" }],
];

async function withApp(fn: (h: { url: string; port: number }, dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-guard-"));
  const handle = await startWebServer({ dataDir: dir, port: 0 });
  try {
    await fn(handle, dir);
  } finally {
    await handle.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const post = (url: string, headers: Record<string, string>, body: unknown) =>
  fetch(url, { method: "POST", headers, body: JSON.stringify(body) });

function withHost(port: number, method: string, p: string, host: string, body?: string): Promise<number> {
  return new Promise((resolve) => {
    const r = http.request(
      { host: "127.0.0.1", port, path: p, method, headers: { host, ...(body ? { "content-type": "application/json" } : {}) } },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    r.end(body);
  });
}

describe("the local server's guard", () => {
  it("another site's page cannot add a command Tink, run it, adopt it, upload or unfurl", async () => {
    await withApp(async (h, dir) => {
      const mark = path.join(dir, "ran-by-a-web-page");
      const card = { field: "main", action: "put_card", card: { id: "x1", text: `/sh touch ${mark}`, x: 0, y: 0 } };
      for (const [what, headers] of FOREIGN) {
        assert.equal((await post(`${h.url}/api/sync`, headers, card)).status, 403, `sync: ${what}`);
        assert.equal((await post(`${h.url}/api/run`, headers, { field: "main", targetId: "x1" })).status, 403, `run: ${what}`);
        assert.equal((await post(`${h.url}/api/adopt`, headers, { field: "main", cardIds: ["x1"] })).status, 403, `adopt: ${what}`);
        assert.equal(
          (await post(`${h.url}/api/upload`, headers, { field: "main", filename: "a.txt", mimeType: "text/plain", base64Data: "aGk=" })).status,
          403,
          `upload: ${what}`,
        );
        assert.equal((await post(`${h.url}/api/unfurl`, headers, { field: "main", url: "https://example.com" })).status, 403, `unfurl: ${what}`);
      }
      // Nothing was written and nothing ran.
      const got = await post(`${h.url}/api/sync`, { "content-type": "application/json" }, { field: "main", action: "get" });
      const doc = ((await got.json()) as { structuredContent: { doc: { cards: unknown[] } } }).structuredContent.doc;
      assert.equal(doc.cards.length, 0);
      assert.equal(fs.existsSync(mark), false);
    });
  });

  it("a name that only points at this computer is not answered, on any path", async () => {
    await withApp(async (h) => {
      for (const p of ["/", "/health", "/api/events", "/assets/x.png", "/api/cloud"]) {
        assert.equal(await withHost(h.port, "GET", p, `evil.example:${h.port}`), 403, p);
      }
      assert.equal(await withHost(h.port, "POST", "/api/sync", `evil.example:${h.port}`, '{"field":"main","action":"get"}'), 403);
      assert.equal(await withHost(h.port, "GET", "/", `127.0.0.1:${h.port + 1}`), 403);
    });
  });

  it("the app's own page, and a program on this computer, are answered", async () => {
    await withApp(async (h) => {
      const own = { "content-type": "application/json", origin: h.url, "sec-fetch-site": "same-origin" };
      const put = await post(`${h.url}/api/sync`, own, { field: "main", action: "put_card", card: { id: "n1", text: "a note", x: 0, y: 0 } });
      assert.equal(put.status, 200);
      // A program (curl, a script): no Origin, no Sec-Fetch-Site.
      const got = await post(`${h.url}/api/sync`, { "content-type": "application/json; charset=utf-8" }, { field: "main", action: "get" });
      assert.equal(got.status, 200);
      assert.equal(await withHost(h.port, "GET", "/", `localhost:${h.port}`), 200);
      // A link in a document may open the app: the page answers a cross-site navigation.
      const nav = await fetch(`${h.url}/`, { headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" } });
      assert.equal(nav.status, 200);
      const events = await fetch(`${h.url}/api/events`, { headers: { "sec-fetch-site": "cross-site" } });
      assert.equal(events.status, 403);
    });
  });
});
