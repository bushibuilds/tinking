// `tinking hide`: the owner takes a public thought off the Collective (it stays public at its address), against a
// small fake of the service's /api/popular/hide door that keeps what it was sent.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { CloudRefusal, HIDE_USAGE, SIGN_IN_FIRST, hideCommand, writeCloud } from "../src/cli/cloud.js";

const KEY = `tk_${"6d".repeat(24)}`;

describe("tinking hide", () => {
  let server: http.Server;
  let api = "";
  let dataDir = "";
  const calls: Array<{ method: string; path: string; auth: string | undefined; body: string }> = [];

  before(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c: Buffer) => (body += c.toString()));
      req.on("end", () => {
        calls.push({ method: req.method ?? "", path: req.url ?? "", auth: req.headers.authorization, body });
        const send = (status: number, v: unknown) => {
          res.writeHead(status, { "content-type": "application/json" });
          res.end(JSON.stringify(v));
        };
        if (req.url !== "/api/popular/hide" || req.method !== "POST") return send(404, { error: "There is no door here." });
        if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { error: "This needs the owner's key." });
        const b = JSON.parse(body || "{}") as { address?: string; hidden?: boolean };
        const m = /\/@([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(b.address ?? "");
        if (!m) return send(400, { error: "Send { address } (the Field's address), or { handle, field }." });
        if (m[2] === "f-gone1") return send(404, { error: "This Field is not here. It may have been taken down." });
        return send(200, { handle: m[1], field: m[2], hidden: b.hidden !== false });
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    api = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(() => new Promise<void>((r) => server.close(() => r())));
  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-hide-"));
    calls.length = 0;
  });

  it("needs a sign-in first", async () => {
    await assert.rejects(hideCommand(dataDir, { address: "https://tinking.app/@ann/f-abcde" }), (e: unknown) => e instanceof CloudRefusal && e.message === SIGN_IN_FIRST);
    assert.equal(calls.length, 0);
  });

  it("hides and shows again with the owner key; the address goes in the body, without any secret", async () => {
    writeCloud(dataDir, { api, key: KEY, handle: "tink" });
    assert.deepEqual(await hideCommand(dataDir, { address: "https://tinking.app/@ann/f-abcde" }), ["@ann/f-abcde is off the Collective. It stays public at its address."]);
    assert.deepEqual(await hideCommand(dataDir, { address: "https://tinking.app/@ann/f-abcde?k=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", show: true }), ["@ann/f-abcde may show in the Collective again."]);
    for (const c of calls) {
      assert.equal(c.path, "/api/popular/hide");
      assert.equal(c.auth, `Bearer ${KEY}`);
      assert.equal(c.method, "POST");
    }
    assert.deepEqual(calls.map((c) => JSON.parse(c.body)), [
      { address: "https://tinking.app/@ann/f-abcde", hidden: true },
      { address: "https://tinking.app/@ann/f-abcde", hidden: false },
    ]);
    assert.ok(!calls.some((c) => c.body.includes("k=")), "a link's secret never leaves");
  });

  it("says the service's refusal, and the usage when asked wrongly", async () => {
    writeCloud(dataDir, { api, key: KEY, handle: "tink" });
    await assert.rejects(hideCommand(dataDir, {}), (e: unknown) => e instanceof CloudRefusal && e.message === HIDE_USAGE);
    await assert.rejects(hideCommand(dataDir, { address: "not an address" }), (e: unknown) => e instanceof CloudRefusal && e.message === HIDE_USAGE);
    assert.equal(calls.length, 0);
    await assert.rejects(hideCommand(dataDir, { address: "https://tinking.app/@ann/f-gone1" }), (e: unknown) => e instanceof CloudRefusal && e.status === 404 && e.message === "This Field is not here. It may have been taken down.");
    writeCloud(dataDir, { api, key: "tk_wrong_key_123", handle: "tink" });
    await assert.rejects(hideCommand(dataDir, { address: "https://tinking.app/@ann/f-abcde" }), (e: unknown) => e instanceof CloudRefusal && e.status === 401);
  });
});
