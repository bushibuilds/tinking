// `tinking allow`: the owner's list of addresses that may sign in while sign-up is closed, against a
// small fake of the service's /api/allow door that keeps what it was sent.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { ALLOW_USAGE, CloudRefusal, SIGN_IN_FIRST, allowCommand, writeCloud } from "../src/cli/cloud.js";

const KEY = `tk_${"5c".repeat(24)}`;

interface Call {
  method: string;
  path: string;
  auth: string | undefined;
  body: string;
}

describe("tinking allow", () => {
  let server: http.Server;
  let api = "";
  let dataDir = "";
  const calls: Call[] = [];
  const list = new Map<string, number>();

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
        if (req.url !== "/api/allow") return send(404, { error: "There is no door here." });
        if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { error: "This needs the owner's key." });
        if (req.method === "GET") return send(200, { allowed: [...list].map(([email, addedAt]) => ({ email, addedAt })) });
        const email = String((JSON.parse(body || "{}") as { email?: string }).email ?? "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) return send(400, { error: "That does not look like an e-mail address." });
        if (req.method === "POST") {
          list.set(email, 1);
          return send(200, { email, allowed: true });
        }
        const was = list.delete(email);
        return send(200, { email, allowed: false, was });
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    api = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(() => new Promise<void>((r) => server.close(() => r())));
  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-allow-"));
    calls.length = 0;
    list.clear();
  });

  it("needs a sign-in first", async () => {
    await assert.rejects(allowCommand(dataDir, { address: "a@example.com" }), (e: unknown) => e instanceof CloudRefusal && e.message === SIGN_IN_FIRST);
    assert.equal(calls.length, 0);
  });

  it("adds, lists and removes, with the owner key, the address in the body and never in the address", async () => {
    writeCloud(dataDir, { api, key: KEY, handle: "tink" });
    assert.deepEqual(await allowCommand(dataDir, { list: true }), ["Nobody is on the list yet."]);
    assert.deepEqual(await allowCommand(dataDir, { address: " Ann@Example.com " }), ["ann@example.com may sign in now."]);
    await allowCommand(dataDir, { address: "bo@example.com" });
    assert.deepEqual(await allowCommand(dataDir, { list: true }), ["2 addresses may sign in:", "  ann@example.com", "  bo@example.com"]);
    assert.deepEqual(await allowCommand(dataDir, { address: "ann@example.com", remove: true }), ["ann@example.com can no longer sign in. If it has an account, it is signed out everywhere; the account and its Fields are kept."]);
    assert.deepEqual(await allowCommand(dataDir, { address: "ann@example.com", remove: true }), ["ann@example.com was not on the list."]);
    for (const c of calls) {
      assert.equal(c.path, "/api/allow");
      assert.equal(c.auth, `Bearer ${KEY}`);
    }
    assert.deepEqual(calls.map((c) => c.method), ["GET", "POST", "POST", "GET", "DELETE", "DELETE"]);
    assert.equal(JSON.parse(calls[1]!.body).email, "Ann@Example.com");
  });

  it("says the service's refusal, and the usage when asked wrongly", async () => {
    writeCloud(dataDir, { api, key: KEY, handle: "tink" });
    await assert.rejects(allowCommand(dataDir, { address: "not an address" }), (e: unknown) => e instanceof CloudRefusal && e.message === "That does not look like an e-mail address.");
    await assert.rejects(allowCommand(dataDir, {}), (e: unknown) => e instanceof CloudRefusal && e.message === ALLOW_USAGE);
    await assert.rejects(allowCommand(dataDir, { list: true, address: "a@example.com" }), (e: unknown) => e instanceof CloudRefusal && e.message === ALLOW_USAGE);
    writeCloud(dataDir, { api, key: "tk_wrong_key_123", handle: "tink" });
    await assert.rejects(allowCommand(dataDir, { list: true }), (e: unknown) => e instanceof CloudRefusal && e.status === 401);
  });
});
