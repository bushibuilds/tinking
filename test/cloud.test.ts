// Publishing (contract section 7): the client, the CLI commands and the local doors, against a
// fake of the service's doors (section 3) that keeps what it was sent.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FieldStore } from "../src/engine/index.js";
import { parsePublished, publishedFiles, type PublishedField } from "../src/engine/published.js";
import {
  NEEDS_OWNER_KEY,
  SESSION_ENDED,
  SIGN_IN_FIRST,
  allowCommand,
  cloudNet,
  cloudStatus,
  WRONG_PAIR,
  login,
  loginWithPassword,
  openLink,
  planCommand,
  previewPublish,
  publish,
  readCloud,
  readPublished,
  unpublish,
} from "../src/cli/cloud.js";
import { startWebServer } from "../src/mcp/web.js";
import { createTinkingMcpServer } from "../src/mcp/server.js";

const KEY = `tk_${"5e".repeat(24)}`;
const PASSWORD = "ann's terminal password";
const SESSION = "ab".repeat(32);
/** The owner's own password and session: the service takes the owner's session where it takes the key. */
const OWNER_PASSWORD = "the owner's terminal password";
const OWNER_SESSION = "cd".repeat(32);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 300 }, (_, i) => i % 251)]);
const repoRoot = path.resolve(import.meta.dirname, "../..");
const binPath = path.join(repoRoot, "bin/tinking.mjs");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

// ---------------------------------------------------------------------------------------------
// The fake service

interface Call {
  method: string;
  path: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}
type Answer = { status: number; body?: unknown; headers?: Record<string, string> };
interface Fake {
  url: string;
  calls: Call[];
  files: Map<string, { bytes: Buffer; sha: string; mime: string }>;
  docs: Map<string, { field: PublishedField; listed: boolean }>;
  pictures: Map<string, Buffer>;
  mode: {
    hang?: boolean;
    conflictOnce?: boolean;
    delete404?: boolean;
    tamper?: Set<string>;
    override?: (c: Call) => Answer | undefined;
  };
  reset: () => void;
  close: () => Promise<void>;
}

async function startFake(): Promise<Fake> {
  const fake = {
    calls: [] as Call[],
    files: new Map(),
    docs: new Map(),
    pictures: new Map(),
    mode: {},
  } as unknown as Fake;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const call: Call = { method: req.method ?? "GET", path: req.url ?? "/", headers: req.headers, body: Buffer.concat(chunks) };
      fake.calls.push(call);
      if (fake.mode.hang) return; // never answers
      const send = (a: Answer) => {
        const raw = a.body === undefined ? "" : Buffer.isBuffer(a.body) ? a.body : typeof a.body === "string" ? a.body : JSON.stringify(a.body);
        res.writeHead(a.status, { "content-type": "application/json", ...(a.headers ?? {}) });
        res.end(raw);
      };
      const o = fake.mode.override?.(call);
      if (o) return send(o);
      const owner = () => {
        const auth = req.headers.authorization;
        const bySession = !auth && req.headers.cookie === `__Host-tinking=${OWNER_SESSION}` && req.headers.origin === fake.url;
        if (auth !== `Bearer ${KEY}` && !bySession) {
          send({ status: 401, body: { error: "This needs the owner's key." } });
          return false;
        }
        return true;
      };
      const p = call.path;
      if (p === "/api/me") return owner() && send({ status: 200, body: { handle: "tink" } });
      if (p === "/api/signin/password" && call.method === "POST") {
        // As the service: JSON { name, password }; the right pair gets { handle } and the session cookie.
        const b = JSON.parse(call.body.toString("utf8") || "{}") as { name?: string; password?: string };
        if ((b.name === "ann" || b.name === "ann@example.com") && b.password === PASSWORD) {
          return send({ status: 200, body: { handle: "ann" }, headers: { "set-cookie": `__Host-tinking=${SESSION}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax` } });
        }
        if (b.name === "tink" && b.password === OWNER_PASSWORD) {
          return send({ status: 200, body: { handle: "tink" }, headers: { "set-cookie": `__Host-tinking=${OWNER_SESSION}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax` } });
        }
        return send({ status: 401, body: { error: "That name and password do not match." } });
      }
      const m = /^\/api\/f\/([^/]+)\/([^/]+)(?:\/(files|picture)(?:\/([^/]+))?)?$/.exec(p);
      if (!m) return send({ status: 404, body: { error: "There is no door here." } });
      const [, h, s, door, sub] = m as unknown as [string, string, string, string | undefined, string | undefined];
      const isOwnerDoor = call.method !== "GET";
      if (isOwnerDoor) {
        if (!owner()) return;
        if (h !== "tink") return send({ status: 403, body: { error: "That key cannot change this handle's Fields." } });
      }
      if (!door) {
        if (call.method === "GET") {
          const d = fake.docs.get(s);
          if (!d) return send({ status: 404, body: { error: "This Field is not here. It may have been taken down." } });
          return send({ status: 200, body: { field: d.field, by: h, listed: d.listed, publishedAt: "2026-12-10T00:00:00.000Z", updatedAt: "2026-12-10T00:00:00.000Z" } });
        }
        if (call.method === "DELETE") {
          if (fake.mode.delete404 || !fake.docs.has(s)) return send({ status: 404, body: { error: "This Field is not here." } });
          fake.docs.delete(s);
          return send({ status: 204 });
        }
        if (call.method === "PUT") {
          const body = JSON.parse(call.body.toString("utf8")) as { field: unknown; listed: boolean };
          let field: PublishedField;
          try {
            field = parsePublished(body.field);
          } catch (e) {
            return send({ status: 400, body: { error: (e as Error).message } });
          }
          const wanted = publishedFiles(field);
          if (fake.mode.conflictOnce) {
            fake.mode.conflictOnce = false;
            fake.files.clear();
          }
          const missing = wanted.filter((a) => !fake.files.has(a));
          if (missing.length) return send({ status: 409, body: { error: "Some files are not up yet. Send them first.", missing } });
          fake.docs.set(s, { field, listed: body.listed });
          return send({ status: 200, body: { url: `${fake.url}/@${h}/${s}` } });
        }
      }
      if (door === "files" && sub === "check" && call.method === "POST") {
        const { files } = JSON.parse(call.body.toString("utf8")) as { files: Array<{ assetId: string; sha256: string }> };
        return send({ status: 200, body: { need: files.filter((f) => fake.files.get(f.assetId)?.sha !== f.sha256).map((f) => f.assetId) } });
      }
      if (door === "files" && sub && call.method === "PUT") {
        const id = decodeURIComponent(sub);
        if (sha(call.body) !== req.headers["x-sha256"]) return send({ status: 400, body: { error: "The bytes do not match x-sha256." } });
        fake.files.set(id, { bytes: call.body, sha: sha(call.body), mime: String(req.headers["content-type"]) });
        return send({ status: 204 });
      }
      if (door === "files" && sub && call.method === "GET") {
        const f = fake.files.get(decodeURIComponent(sub));
        if (!f) return send({ status: 404, body: { error: "This file is not here." } });
        const bytes = fake.mode.tamper?.has(decodeURIComponent(sub)) ? Buffer.concat([f.bytes, Buffer.from("x")]) : f.bytes;
        res.writeHead(200, { "content-type": f.mime });
        return res.end(bytes);
      }
      if (door === "picture" && call.method === "PUT") {
        fake.pictures.set(s, call.body);
        return send({ status: 204 });
      }
      send({ status: 404, body: { error: "There is no door here." } });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address() as { port: number };
  fake.url = `http://127.0.0.1:${addr.port}`;
  fake.reset = () => {
    fake.calls.length = 0;
    fake.files.clear();
    fake.docs.clear();
    fake.pictures.clear();
    fake.mode = {};
  };
  fake.close = () =>
    new Promise<void>((r) => {
      server.closeAllConnections();
      server.close(() => r());
    });
  return fake;
}

// ---------------------------------------------------------------------------------------------
// A rich synthetic Field

function tmpDir(tag: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `tk-cloud-${tag}-`));
}

/** A note, a /table with its result, a picture, a wire, a /sh that printed, a chat, a path, and a file that is not here. */
function richField(store: FieldStore): { id: string; imageId: string } {
  const { id } = store.createField("Rich");
  const note = store.putCard(id, { text: "# Plans\nA plain note about the week.", x: 0, y: 0 });
  const table = store.putCard(id, { text: "/table\nitem,qty\na,3", x: 300, y: 0 });
  store.putCard(id, { text: "/sh ls /tmp", x: 0, y: 300 });
  store.putCard(id, { text: "/chat Pricing ideas", x: 300, y: 300 });
  store.putCard(id, { text: "Logs live in /\u0055sers/bob/logs/today.txt", x: 600, y: 300 });
  store.putWire(id, { fromId: note.id, toId: table.id, kind: "flow" });
  const { asset } = store.uploadAsset(id, { filename: "photo.png", mimeType: "image/png", buffer: PNG, x: 600, y: 0 });
  const doc = store.load(id);
  for (const c of doc.cards) {
    if (c.text.startsWith("/table")) {
      c.status = "ran";
      c.lastOutput = [{ item: "a", qty: 3 }];
    }
    if (c.text.startsWith("/sh")) {
      c.status = "ran";
      c.lastOutput = "secret listing";
    }
    if (c.text.startsWith("/chat")) {
      c.meta = { ...(c.meta ?? {}), chatMessages: [{ id: "m1", role: "user", text: "Hi", createdAt: "2026-12-01T00:00:00.000Z" }] };
    }
    if (c.meta?.attachments?.length) {
      // A wrong size in the document: the stored file's real size is what goes up.
      c.meta.attachments[0]!.sizeBytes = 1;
      c.meta.attachments.push({ assetId: "0123456789-gone.png", name: "gone.png", mimeType: "image/png", sizeBytes: 50, kind: "image", createdAt: "2026-12-01T00:00:00.000Z" });
    }
  }
  store.save(doc, false);
  return { id, imageId: asset.assetId };
}

function runCli(args: string[], env: Record<string, string> = {}, input?: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [binPath, ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
    if (input !== undefined) child.stdin?.end(input);
  });
}

// ---------------------------------------------------------------------------------------------

describe("Cloud publishing (contract section 7)", () => {
  let fake: Fake;
  let other: Fake;
  before(async () => {
    fake = await startFake();
    other = await startFake();
  });
  after(async () => {
    await fake.close();
    await other.close();
  });
  beforeEach(() => {
    fake.reset();
    other.reset();
    cloudNet.timeoutMs = 30_000;
    cloudNet.uploadTimeoutMs = 300_000;
  });

  async function signedIn(tag: string) {
    const dir = tmpDir(tag);
    const store = new FieldStore(dir);
    await login(dir, { key: KEY, api: fake.url });
    fake.calls.length = 0;
    return { dir, store };
  }

  describe("login", () => {
    it("asks /api/me, writes cloud.json with mode 0600, returns the handle", async () => {
      const dir = tmpDir("login");
      fs.writeFileSync(path.join(dir, "cloud.json"), "{}", { mode: 0o644 });
      const handle = await login(dir, { key: KEY, api: fake.url });
      assert.equal(handle, "tink");
      assert.equal(fake.calls[0]!.path, "/api/me");
      assert.equal(fake.calls[0]!.headers.authorization, `Bearer ${KEY}`);
      assert.equal(fs.statSync(path.join(dir, "cloud.json")).mode & 0o777, 0o600);
      assert.deepEqual(readCloud(dir), { api: fake.url, key: KEY, handle: "tink" });
    });

    it("a bad key: That key was not accepted, nothing written, the key in no message", async () => {
      const dir = tmpDir("badkey");
      const bad = `${KEY}x`;
      await assert.rejects(login(dir, { key: bad, api: fake.url }), (e: Error) => {
        assert.equal(e.message, "That key was not accepted.");
        assert.ok(!e.message.includes(bad));
        return true;
      });
      assert.equal(fs.existsSync(path.join(dir, "cloud.json")), false);
    });

    it("refuses http to a host that is not this computer, before any call", async () => {
      const dir = tmpDir("http");
      await assert.rejects(login(dir, { key: KEY, api: "http://example.com" }), /must start with https/);
      await assert.rejects(login(dir, { key: KEY, api: "http://127.0.0.1.example.com:1" }), /must start with https/);
      assert.equal(fake.calls.length, 0);
    });

    it("the CLI prints Signed in as @tink., reads TINKING_KEY, and never prints the key", async () => {
      const dir = tmpDir("cli-login");
      const a = await runCli(["login", "--key", KEY, "--api", fake.url, "--data-dir", dir]);
      assert.equal(a.code, 0, a.stderr);
      assert.equal(a.stdout, "Signed in as @tink.\n");
      const b = await runCli(["login", "--api", fake.url, "--data-dir", dir], { TINKING_KEY: KEY });
      assert.equal(b.stdout, "Signed in as @tink.\n");
      const c = await runCli(["login", "--key", `${KEY}x`, "--api", fake.url, "--data-dir", dir]);
      assert.equal(c.code, 1);
      assert.equal(c.stderr.trim(), "That key was not accepted.");
      const d = await runCli(["login", "--data-dir", dir], { TINKING_KEY: "" });
      assert.equal(d.code, 1);
      assert.match(d.stderr, /--key <your key>.*TINKING_KEY/);
      for (const r of [a, b, c, d]) assert.ok(!(r.stdout + r.stderr).includes(KEY.slice(3)), "the key was printed");
    });
  });

  describe("login by name and password", () => {
    it("trades them for the session; keeps only the session (0600); sends Origin; the password is written nowhere", async () => {
      const dir = tmpDir("pw-login");
      const handle = await loginWithPassword(dir, { name: "ann", password: PASSWORD, api: fake.url });
      assert.equal(handle, "ann");
      const c = fake.calls.at(-1)!;
      assert.equal(c.path, "/api/signin/password");
      assert.equal(c.headers.origin, fake.url);
      assert.equal(c.headers.authorization, undefined);
      assert.deepEqual(JSON.parse(c.body.toString("utf8")), { name: "ann", password: PASSWORD });
      const file = path.join(dir, "cloud.json");
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.ok(!fs.readFileSync(file, "utf8").includes(PASSWORD));
      assert.deepEqual(readCloud(dir), { api: fake.url, key: "", handle: "ann", session: SESSION });
    });

    it("a wrong pair: one line, nothing written, the password in no message", async () => {
      const dir = tmpDir("pw-wrong");
      await assert.rejects(loginWithPassword(dir, { name: "ann", password: "not it at all", api: fake.url }), (e: Error) => {
        assert.equal(e.message, WRONG_PAIR);
        assert.ok(!e.message.includes("not it at all"));
        return true;
      });
      assert.equal(fs.existsSync(path.join(dir, "cloud.json")), false);
    });

    it("the CLI: --name and the password on the input (no terminal) signs in; without a terminal or --name it says how", async () => {
      const dir = tmpDir("pw-cli");
      const a = await runCli(["login", "--name", "ann", "--api", fake.url, "--data-dir", dir], { TINKING_KEY: "" }, `${PASSWORD}\n`);
      assert.equal(a.code, 0, a.stderr);
      assert.equal(a.stdout, "Signed in as @ann.\n");
      assert.ok(!(a.stdout + a.stderr).includes(PASSWORD), "the password was printed");
      assert.equal(readCloud(dir)?.session, SESSION);
      const b = await runCli(["login", "--name", "ann", "--api", fake.url, "--data-dir", dir], { TINKING_KEY: "" }, "wrong one\n");
      assert.equal(b.code, 1);
      assert.equal(b.stderr.trim().split("\n").at(-1), WRONG_PAIR);
      const c = await runCli(["login", "--api", fake.url, "--data-dir", dir], { TINKING_KEY: "" }, "");
      assert.equal(c.code, 1);
      assert.match(c.stderr, /tinking login \(name and password\).*--key <your key>/);
    });
  });

  describe("the session is what the commands use; the owner key is kept", () => {
    it("a sign-in by password after the key keeps the key (with its handle) and uses the session", async () => {
      const dir = tmpDir("pw-keeps-key");
      await login(dir, { key: KEY, api: fake.url });
      assert.equal(await loginWithPassword(dir, { name: "ann", password: PASSWORD, api: fake.url }), "ann");
      assert.deepEqual(readCloud(dir), { api: fake.url, key: KEY, handle: "ann", session: SESSION, keyHandle: "tink" });
      // Another sign-in by password: the key is still there.
      await loginWithPassword(dir, { name: "tink", password: OWNER_PASSWORD, api: fake.url });
      assert.deepEqual(readCloud(dir), { api: fake.url, key: KEY, handle: "tink", session: OWNER_SESSION, keyHandle: "tink" });
      // The key again: the key is in use.
      await login(dir, { key: KEY, api: fake.url });
      assert.deepEqual(readCloud(dir), { api: fake.url, key: KEY, handle: "tink" });
    });

    it("publish and unpublish send the session (cookie and Origin), never the key", async () => {
      const dir = tmpDir("pw-publish");
      const store = new FieldStore(dir);
      await login(dir, { key: KEY, api: fake.url });
      await loginWithPassword(dir, { name: "tink", password: OWNER_PASSWORD, api: fake.url });
      fake.calls.length = 0;
      const { id } = richField(store);
      const { url } = await publish(store, dir, id, { listed: false, picturePng: PNG });
      assert.equal(url, `${fake.url}/@tink/rich`);
      assert.ok(fake.calls.length >= 3);
      for (const c of fake.calls) {
        assert.equal(c.headers.authorization, undefined);
        assert.equal(c.headers.cookie, `__Host-tinking=${OWNER_SESSION}`);
        assert.equal(c.headers.origin, fake.url);
      }
      fake.calls.length = 0;
      await unpublish(store, dir, id);
      assert.deepEqual(fake.calls.map((c) => [c.method, c.headers.cookie, c.headers.authorization]), [["DELETE", `__Host-tinking=${OWNER_SESSION}`, undefined]]);
    });

    it("a session the service no longer knows says to sign in again; the session is never in a message", async () => {
      const dir = tmpDir("pw-ended");
      const store = new FieldStore(dir);
      await loginWithPassword(dir, { name: "ann", password: PASSWORD, api: fake.url });
      const { id } = richField(store);
      await assert.rejects(publish(store, dir, id, { listed: false }), (e: Error) => {
        assert.equal(e.message, SESSION_ENDED);
        assert.ok(!e.message.includes(SESSION));
        return true;
      });
    });

    it("plan reads the billing with the session", async () => {
      const dir = tmpDir("pw-plan");
      await loginWithPassword(dir, { name: "ann", password: PASSWORD, api: fake.url });
      fake.calls.length = 0;
      fake.mode.override = (c) =>
        c.path === "/api/plans" ? { status: 200, body: { plans: [] } } : c.path === "/api/billing" ? { status: 200, body: { handle: "ann", member: false, plan: null, status: null } } : undefined;
      try {
        await planCommand(dir, []);
      } finally {
        fake.mode.override = undefined;
      }
      const billing = fake.calls.find((c) => c.path === "/api/billing")!;
      assert.equal(billing.headers.cookie, `__Host-tinking=${SESSION}`);
      assert.equal(billing.headers.authorization, undefined);
      assert.equal(fake.calls.find((c) => c.path === "/api/plans")!.headers.cookie, undefined, "the price list carries nothing");
    });

    it("allow needs the owner key and says so; with the key kept, it uses the key", async () => {
      const dir = tmpDir("pw-allow");
      await loginWithPassword(dir, { name: "ann", password: PASSWORD, api: fake.url });
      fake.calls.length = 0;
      await assert.rejects(allowCommand(dir, { list: true }), (e: Error) => e.message === NEEDS_OWNER_KEY);
      assert.equal(fake.calls.length, 0, "nothing sent");
      const dir2 = tmpDir("pw-allow-key");
      await login(dir2, { key: KEY, api: fake.url });
      await loginWithPassword(dir2, { name: "ann", password: PASSWORD, api: fake.url });
      fake.calls.length = 0;
      fake.mode.override = (c) => (c.path === "/api/allow" ? { status: 200, body: { allowed: [] } } : undefined);
      try {
        assert.deepEqual(await allowCommand(dir2, { list: true }), ["Nobody is on the list yet."]);
      } finally {
        fake.mode.override = undefined;
      }
      assert.equal(fake.calls[0]!.headers.authorization, `Bearer ${KEY}`);
      assert.equal(fake.calls[0]!.headers.cookie, undefined);
    });
  });

  describe("preview", () => {
    it("counts a rich Field, real file sizes, an SVG picture; a file not here is left out", async () => {
      const { dir, store } = await signedIn("preview");
      const { id, imageId } = richField(store);
      const p = previewPublish(store, dir, id);
      assert.equal(p.url, `${fake.url}/@tink/rich`);
      assert.equal(p.report.tinks, 6);
      assert.equal(p.report.wires, 1);
      assert.deepEqual(p.report.files.map((f) => f.assetId), [imageId]);
      assert.equal(p.report.files[0]!.sizeBytes, PNG.byteLength);
      assert.equal(p.report.files[0]!.mimeType, "image/png");
      assert.equal(p.report.fileBytes, PNG.byteLength);
      assert.equal(p.report.tables, 1);
      assert.equal(p.report.chats, 1);
      assert.equal(p.report.commandOutputsLeftOut, 1);
      assert.deepEqual(p.report.warnings.map((w) => w.kind), ["path"]);
      assert.match(p.picture, /^<svg[\s>]/);
      assert.equal(fake.calls.length, 0, "a preview calls nothing");
    });

    it("a Field that is not there is a plain sentence", async () => {
      const { dir, store } = await signedIn("nofield");
      assert.throws(() => previewPublish(store, dir, "nope"), /There is no Field called "nope"\./);
    });

    it("refuses a 26 MB file before any network call, naming it", async () => {
      const { dir, store } = await signedIn("big");
      const { id } = store.createField("Big one");
      const bytes = Buffer.alloc(26_000_000, 7);
      const assetId = `${sha(bytes).slice(0, 10)}-big.mov`;
      fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
      fs.writeFileSync(path.join(dir, "assets", assetId), bytes);
      const c = store.putCard(id, { text: "A film" });
      const doc = store.load(id);
      doc.cards.find((x) => x.id === c.id)!.meta = {
        attachments: [{ assetId, name: "big.mov", mimeType: "video/quicktime", sizeBytes: 10, kind: "video", createdAt: "2026-12-01T00:00:00.000Z" }],
      };
      store.save(doc, false);
      await assert.rejects(publish(store, dir, id, { listed: false }), (e: Error) => {
        assert.equal(e.message, "The file big.mov is 26 MB. A published Field can carry files up to 25 MB.");
        return true;
      });
      assert.equal(fake.calls.length, 0);
    });
  });

  describe("publish", () => {
    it("check, only the needed files, the picture, the document last; sha256 right; entry written", async () => {
      const { dir, store } = await signedIn("pub");
      const { id, imageId } = richField(store);
      const { url } = await publish(store, dir, id, { listed: false, picturePng: PNG });
      assert.equal(url, `${fake.url}/@tink/rich`);
      assert.deepEqual(
        fake.calls.map((c) => `${c.method} ${c.path}`),
        [
          "POST /api/f/tink/rich/files/check",
          `PUT /api/f/tink/rich/files/${imageId}`,
          "PUT /api/f/tink/rich/picture",
          "PUT /api/f/tink/rich",
        ],
      );
      const put = fake.calls[1]!;
      assert.equal(put.headers["x-sha256"], sha(PNG));
      assert.equal(put.headers["content-type"], "image/png");
      assert.ok(put.body.equals(PNG));
      for (const c of fake.calls) assert.equal(c.headers.authorization, `Bearer ${KEY}`);
      const body = JSON.parse(fake.calls[3]!.body.toString("utf8"));
      assert.equal(body.listed, false);
      assert.equal(body.field.cards.length, 6);
      assert.ok(!JSON.stringify(body).includes("secret listing"), "a command Tink's output never goes up");
      assert.ok(!JSON.stringify(body).includes("0123456789-gone.png"), "a file not here is left out");
      const entry = readPublished(dir)[id]!;
      assert.equal(entry.url, url);
      assert.equal(entry.slug, "rich");
      assert.equal(entry.handle, "tink");
      assert.equal(entry.listed, false);
      assert.equal(entry.revision, store.loadReadOnly(id).revision);

      // Unchanged and published again, on the shelf this time: no file goes up again.
      fake.calls.length = 0;
      await publish(store, dir, id, { listed: true });
      assert.deepEqual(fake.calls.map((c) => `${c.method} ${c.path}`), ["POST /api/f/tink/rich/files/check", "PUT /api/f/tink/rich"]);
      assert.equal(JSON.parse(fake.calls[1]!.body.toString("utf8")).listed, true);
      assert.equal(readPublished(dir)[id]!.listed, true);
      assert.equal(readPublished(dir)[id]!.publishedAt, entry.publishedAt, "the first publishing time is kept");
    });

    it("on 409 { missing } sends those files and tries the document once more", async () => {
      const { dir, store } = await signedIn("409");
      const { id, imageId } = richField(store);
      fake.mode.conflictOnce = true;
      await publish(store, dir, id, { listed: false });
      assert.deepEqual(
        fake.calls.map((c) => `${c.method} ${c.path}`),
        [
          "POST /api/f/tink/rich/files/check",
          `PUT /api/f/tink/rich/files/${imageId}`,
          "PUT /api/f/tink/rich",
          `PUT /api/f/tink/rich/files/${imageId}`,
          "PUT /api/f/tink/rich",
        ],
      );
      assert.ok(readPublished(dir)[id]);
    });

    it("nothing is recorded when the document is refused; the server's own sentence comes back", async () => {
      const { dir, store } = await signedIn("refused");
      const { id } = richField(store);
      for (const [status, error] of [
        [400, "This is not a published thought. It is not version 1."],
        [413, "A published Field can be at most 2 MB."],
        [403, "That key cannot change this handle's Fields."],
        [401, "This needs the owner's key."],
      ] as const) {
        fake.mode.override = (c) => (c.method === "PUT" && c.path === "/api/f/tink/rich" ? { status, body: { error } } : undefined);
        await assert.rejects(publish(store, dir, id, { listed: false }), (e: Error) => {
          assert.equal(e.message, error);
          return true;
        });
        assert.equal(readPublished(dir)[id], undefined);
      }
    });

    it("the link is ours, never the address the service answers with", async () => {
      const { dir, store } = await signedIn("ourlink");
      const { id } = richField(store);
      fake.mode.override = (c) => (c.method === "PUT" && c.path === "/api/f/tink/rich" ? { status: 200, body: { url: "https://evil.example/phish" } } : undefined);
      const { url } = await publish(store, dir, id, { listed: false });
      assert.equal(url, `${fake.url}/@tink/rich`);
      assert.equal(readPublished(dir)[id]!.url, `${fake.url}/@tink/rich`);
    });

    it("a picture that is not a PNG is left out", async () => {
      const { dir, store } = await signedIn("notpng");
      const { id } = richField(store);
      await publish(store, dir, id, { listed: false, picturePng: Buffer.from("GIF89a not a png at all") });
      assert.ok(!fake.calls.some((c) => c.path.endsWith("/picture")));
    });

    it("a service that hangs: a plain sentence after the timeout", async () => {
      const { dir, store } = await signedIn("hang");
      const { id } = richField(store);
      cloudNet.timeoutMs = 300;
      fake.mode.hang = true;
      await assert.rejects(publish(store, dir, id, { listed: false }), /did not answer in time\./);
      assert.equal(readPublished(dir)[id], undefined);
    });

    it("not signed in: Sign in first", async () => {
      const dir = tmpDir("nosign");
      const store = new FieldStore(dir);
      const { id } = richField(store);
      assert.throws(() => previewPublish(store, dir, id), (e: Error) => e.message === SIGN_IN_FIRST);
    });
  });

  describe("unpublish and status", () => {
    it("status says changed after an edit; unpublish deletes and removes the entry", async () => {
      const { dir, store } = await signedIn("unpub");
      const { id } = richField(store);
      assert.deepEqual(cloudStatus(store, dir, id), { configured: true, handle: "tink", host: new URL(fake.url).host });
      await publish(store, dir, id, { listed: true });
      const s1 = cloudStatus(store, dir, id);
      assert.ok(s1.configured && s1.link);
      assert.equal(s1.link.changed, false);
      assert.equal(s1.link.listed, true);
      store.putCard(id, { text: "A new thought" });
      const s2 = cloudStatus(store, dir, id);
      assert.ok(s2.configured && s2.link && s2.link.changed === true);
      assert.ok(!JSON.stringify(s2).includes(KEY));

      fake.calls.length = 0;
      await unpublish(store, dir, id);
      assert.deepEqual(fake.calls.map((c) => `${c.method} ${c.path}`), ["DELETE /api/f/tink/rich"]);
      assert.equal(readPublished(dir)[id], undefined);
      assert.equal(fake.docs.has("rich"), false);
    });

    it("a 404 from the service counts as done", async () => {
      const { dir, store } = await signedIn("unpub404");
      const { id } = richField(store);
      await publish(store, dir, id, { listed: false });
      fake.mode.delete404 = true;
      await unpublish(store, dir, id);
      assert.equal(readPublished(dir)[id], undefined);
    });
  });

  describe("openLink", () => {
    async function published() {
      const { dir, store } = await signedIn("src");
      const { id, imageId } = richField(store);
      await publish(store, dir, id, { listed: false });
      return { imageId, link: `${fake.url}/@tink/rich` };
    }

    it("imports with every Tink authored imported, auto-run paused, the picture under the same id", async () => {
      const { imageId, link } = await published();
      const dir2 = tmpDir("open");
      const store2 = new FieldStore(dir2);
      const id = await openLink(store2, link);
      const doc = store2.loadReadOnly(id);
      assert.equal(doc.cards.length, 6);
      assert.ok(doc.cards.every((c) => c.author === "imported" && c.adoptedHash === null));
      assert.ok(doc.wires.every((w) => w.author === "imported"));
      assert.equal(doc.autoDispatchPaused, true);
      assert.ok(store2.hasAsset(imageId));
      assert.ok(store2.getAsset(imageId).buffer.equals(PNG));
      const att = doc.cards.flatMap((c) => c.meta?.attachments ?? []).find((a) => a.assetId === imageId)!;
      assert.notEqual(att.missing, true);
    });

    it("a picture sent without its hidden data is kept under the id its own bytes give, and the Field names it so", async () => {
      const { imageId, link } = await published();
      fake.mode.tamper = new Set([imageId]);
      const dir2 = tmpDir("tamper");
      const store2 = new FieldStore(dir2);
      const id = await openLink(store2, link);
      assert.equal(store2.hasAsset(imageId), false);
      const sent = Buffer.concat([PNG, Buffer.from("x")]);
      const own = sha(sent).slice(0, 10) + imageId.slice(10);
      assert.ok(store2.getAsset(own).buffer.equals(sent));
      const doc = store2.loadReadOnly(id);
      assert.ok(!JSON.stringify(doc).includes(imageId), "nothing names the old id");
      const att = doc.cards.flatMap((c) => c.meta?.attachments ?? []).find((a) => a.assetId === own)!;
      assert.notEqual(att.missing, true);
    });

    it("the slug in the path names the Field, not the document's name", async () => {
      const field = { published: 1, name: "something-else", title: "", cards: [{ id: "a", x: 0, y: 0, w: 200, h: 80, text: "Hello", color: "paper", boxId: null }], boxes: [], wires: [] };
      fake.mode.override = (c) => (c.method === "GET" && c.path === "/api/f/tink/the-slug" ? { status: 200, body: { field, by: "tink" } } : undefined);
      const id = await openLink(new FieldStore(tmpDir("slug")), `${fake.url}/@tink/the-slug`);
      assert.equal(id, "the-slug");
    });

    it("a 3 MB document is refused while reading", async () => {
      fake.mode.override = (c) =>
        c.method === "GET" ? { status: 200, body: `{"field":{"published":1,"name":"x","title":"${"a".repeat(3_000_000)}"}}` } : undefined;
      await assert.rejects(openLink(new FieldStore(tmpDir("3mb")), `${fake.url}/@tink/huge`), /larger than a published thought can be/);
    });

    it("refuses links that are not exactly https://host/@h/s", async () => {
      const store2 = new FieldStore(tmpDir("bad"));
      for (const bad of [
        `${fake.url}/@tink/../rich`,
        `${fake.url}/@a/../b`,
        `${fake.url}/@tink/rich?x=1`,
        `${fake.url}/@tink/rich#x`,
        `ftp://127.0.0.1/@tink/rich`,
        `file:///@tink/rich`,
        `http://example.com/@tink/rich`,
        `${fake.url}/@Tink/rich`,
        `${fake.url}/@tink/rich/more`,
        `${fake.url}/tink/rich`,
      ]) {
        await assert.rejects(openLink(store2, bad), /That is not a Tinking link\./, bad);
      }
      assert.equal(fake.calls.length, 0);
    });

    it("a redirect to another host is not followed", async () => {
      fake.mode.override = (c) =>
        c.method === "GET" ? { status: 302, body: "", headers: { location: `${other.url.replace("127.0.0.1", "localhost")}/api/f/tink/rich` } } : undefined;
      await assert.rejects(openLink(new FieldStore(tmpDir("redir")), `${fake.url}/@tink/rich`));
      assert.equal(other.calls.length, 0);
    });
  });

  describe("the local doors", () => {
    async function app(tag: string) {
      const dir = tmpDir(tag);
      const handle = await startWebServer({ dataDir: dir, port: 0 });
      const texts: string[] = [];
      const ask = async (p: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
        const r = await fetch(`${handle.url}${p}`, {
          method: init.method ?? "GET",
          headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
          ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        });
        const text = await r.text();
        texts.push(text);
        return { status: r.status, json: JSON.parse(text) as Record<string, unknown> };
      };
      return { dir, handle, ask, texts };
    }

    it("with no cloud.json: configured false, the POST doors say Sign in first", async () => {
      const { handle, ask } = await app("doors-none");
      try {
        assert.deepEqual((await ask("/api/cloud?field=x")).json, { configured: false });
        for (const door of ["preview", "publish", "unpublish"]) {
          const r = await ask(`/api/cloud/${door}`, { method: "POST", body: { field: "x" } });
          assert.equal(r.status, 409);
          assert.deepEqual(r.json, { error: SIGN_IN_FIRST });
        }
      } finally {
        await handle.close();
      }
    });

    it("the guard refuses a foreign Origin, a foreign Host, a cross-site fetch and a form post", async () => {
      const { handle, ask } = await app("doors-guard");
      try {
        assert.equal((await ask("/api/cloud", { headers: { origin: "https://evil.example" } })).status, 403);
        assert.equal((await ask("/api/cloud/preview", { method: "POST", body: { field: "x" }, headers: { origin: "http://127.0.0.1:1" } })).status, 403);
        assert.equal((await ask("/api/cloud", { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
        const form = await fetch(`${handle.url}/api/cloud/unpublish`, { method: "POST", headers: { "content-type": "text/plain" }, body: '{"field":"x"}' });
        assert.equal(form.status, 403);
        const foreignHost = await new Promise<number>((resolve) => {
          const r = http.request({ host: "127.0.0.1", port: handle.port, path: "/api/cloud", headers: { host: `evil.example:${handle.port}` } }, (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          });
          r.end();
        });
        assert.equal(foreignHost, 403);
        // The app's own page passes.
        assert.equal((await ask("/api/cloud", { headers: { origin: handle.url } })).status, 200);
      } finally {
        await handle.close();
      }
    });

    it("answers in the contract's shapes and never sends the key", async () => {
      const { dir, handle, ask, texts } = await app("doors");
      try {
        await login(dir, { key: KEY, api: fake.url });
        const { id } = richField(new FieldStore(dir));
        const host = new URL(fake.url).host;
        assert.deepEqual((await ask(`/api/cloud?field=${id}`)).json, { configured: true, handle: "tink", host });

        const pre = await ask("/api/cloud/preview", { method: "POST", body: { field: id } });
        assert.equal(pre.status, 200);
        assert.deepEqual(Object.keys(pre.json).sort(), ["picture", "report", "title", "url"]);
        assert.equal(pre.json.url, `${fake.url}/@tink/rich`);
        assert.match(String(pre.json.picture), /^<svg/);

        fake.calls.length = 0;
        const pub = await ask("/api/cloud/publish", { method: "POST", body: { field: id, listed: true, picturePng: Buffer.from("not a png").toString("base64") } });
        assert.deepEqual(pub.json, { url: `${fake.url}/@tink/rich` });
        assert.ok(!fake.calls.some((c) => c.path.endsWith("/picture")), "a picture that is not a PNG is ignored");
        assert.equal(fake.docs.get("rich")!.listed, true);

        fake.calls.length = 0;
        await ask("/api/cloud/publish", { method: "POST", body: { field: id, listed: false, picturePng: PNG.toString("base64") } });
        assert.ok(fake.pictures.get("rich")!.equals(PNG));

        const st = await ask(`/api/cloud?field=${id}`);
        assert.deepEqual(Object.keys(st.json).sort(), ["configured", "handle", "host", "link"]);
        const link = st.json.link as Record<string, unknown>;
        assert.deepEqual(Object.keys(link).sort(), ["changed", "listed", "publishedAt", "url"]);
        assert.equal(link.changed, false);

        const none = await ask("/api/cloud/preview", { method: "POST", body: { field: "nope" } });
        assert.equal(none.status, 404);
        assert.deepEqual(none.json, { error: 'There is no Field called "nope".' });

        const big = await fetch(`${handle.url}/api/cloud/publish`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ field: id, listed: false, picturePng: "A".repeat(1_100_000) }),
        }).catch(() => null);
        if (big) assert.equal(big.status, 413);

        const un = await ask("/api/cloud/unpublish", { method: "POST", body: { field: id } });
        assert.deepEqual(un.json, { ok: true });
        assert.deepEqual((await ask(`/api/cloud?field=${id}`)).json, { configured: true, handle: "tink", host });

        for (const t of texts) assert.ok(!t.includes(KEY), "a door sent the key");
      } finally {
        await handle.close();
      }
    });
  });

  describe("never an AI tool", () => {
    it("no MCP tool and no sync action publishes or reaches the cloud", async () => {
      const store = new FieldStore(tmpDir("mcp"));
      const server = createTinkingMcpServer({ store });
      const [a, b] = InMemoryTransport.createLinkedPair();
      // A client that shows the page sees the most tools, app_sync among them.
      const client = new Client({ name: "cloud-test", version: "1.0.0" }, { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } as never });
      await Promise.all([server.connect(a), client.connect(b)]);
      try {
        const { tools } = await client.listTools();
        assert.ok(tools.length > 10);
        assert.deepEqual(tools.map((t) => t.name).filter((n) => /publish|cloud/i.test(n)), []);
        const sync = tools.find((t) => t.name === "app_sync")!;
        const actions = ((sync.inputSchema.properties as Record<string, { enum?: string[] }>).action?.enum ?? []) as string[];
        assert.ok(actions.length > 10);
        // import_published only reads a shared Field into a new local one; it sends nothing anywhere.
        assert.deepEqual(actions.filter((x) => /publish|cloud/i.test(x)), ["import_published"]);
        for (const t of tools) assert.ok(!/\/api\/cloud|tinking login|cloud\.json/.test(JSON.stringify(t)), t.name);
        // Plans and paying (`tinking plan`) are the person's alone.
        const money = /plan|billing|checkout|portal|stripe/i;
        assert.deepEqual(tools.map((t) => t.name).filter((n) => money.test(n)), []);
        assert.deepEqual(actions.filter((x) => money.test(x)), []);
        for (const t of tools) assert.ok(!/api\/billing|api\/plans|tinking plan/.test(JSON.stringify(t)), t.name);
      } finally {
        await client.close();
        await server.close();
      }
    });
  });
});
