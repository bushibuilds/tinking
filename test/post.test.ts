// `tinking post` (contract section 59): an editable thought on the account's Desk, from a Field here or from a fixed
// page of the account's; every file checked by its SHA-256; resumable; a session made for the run always ended.
// Against a fake of the service's doors (the service's own tests and scripts/cli-e2e.mjs there run the real ones).
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { login, loginWithPassword, publish } from "../src/cli/cloud.js";
import { postCommand, RUN_SESSION_MINUTES } from "../src/cli/post.js";

const KEY = `tk_${"7a".repeat(24)}`;
const PASSWORD = "ann's terminal password";
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const repoRoot = path.resolve(import.meta.dirname, "../..");
const binPath = path.join(repoRoot, "bin/tinking.mjs");

interface Call {
  method: string;
  path: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}
interface Thought {
  field: string;
  title: string;
  doc: { cards: Array<{ id: string; author: string }> };
  files: Map<string, string>;
  visibility: string;
}
interface Fake {
  url: string;
  calls: Call[];
  sessions: Map<string, { handle: string; minutes: number | null }>;
  thoughts: Map<string, Thought>;
  pages: Map<string, { files: Map<string, string> }>;
  /** Fails a PUT of a file this many times (500). */
  failPut: Map<string, number>;
  failCreate?: number;
  reset(): void;
  close(): Promise<void>;
}

async function startFake(): Promise<Fake> {
  const fake = { calls: [], sessions: new Map(), thoughts: new Map(), pages: new Map(), failPut: new Map() } as unknown as Fake;
  let n = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const call: Call = { method: req.method ?? "GET", path: req.url ?? "/", headers: req.headers, body: Buffer.concat(chunks) };
      fake.calls.push(call);
      const send = (status: number, body?: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { "content-type": "application/json", ...headers });
        res.end(body === undefined ? "" : JSON.stringify(body));
      };
      const json = () => JSON.parse(call.body.toString("utf8") || "{}");
      const p = call.path;
      const sameSite = req.headers.origin === fake.url;
      const token = /__Host-tinking=([0-9a-f]{64})/.exec(String(req.headers.cookie ?? ""))?.[1];
      const who = token && sameSite ? fake.sessions.get(token)?.handle : undefined;
      if (p === "/api/me") return req.headers.authorization === `Bearer ${KEY}` ? send(200, { handle: "tink" }) : send(401, { error: "no" });
      if (p === "/api/signin/password") {
        const b = json();
        if (b.name !== "ann" || b.password !== PASSWORD) return send(401, { error: "That name and password do not match." });
        const t = randomBytes(32).toString("hex");
        fake.sessions.set(t, { handle: "ann", minutes: null });
        return send(200, { handle: "ann" }, { "set-cookie": `__Host-tinking=${t}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax` });
      }
      if (p === "/api/key" && call.method === "POST") {
        if (!sameSite) return send(403, { error: "This must come from a page of this site." });
        const b = json();
        if (b.key !== KEY) return send(401, { error: "That key is not an owner's key." });
        const t = randomBytes(32).toString("hex");
        fake.sessions.set(t, { handle: "tink", minutes: typeof b.minutes === "number" ? b.minutes : null });
        return send(200, { handle: "tink" }, { "set-cookie": `__Host-tinking=${t}; Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax` });
      }
      if (p === "/api/signout" && call.method === "POST") {
        if (!sameSite) return send(403, { error: "This must come from a page of this site." });
        if (token) fake.sessions.delete(token);
        return send(204);
      }
      let m = /^\/api\/live\/([a-z0-9-]+)(?:\/([a-z0-9-]+)(?:\/(files|visibility|links)(?:\/([^/]+))?)?)?$/.exec(p);
      if (m) {
        const [, h, f, door, sub] = m;
        if (!who) return send(401, { error: "Sign in first." });
        if (who !== h) return send(403, { error: "That is not your handle." });
        if (!f && call.method === "POST") {
          if (fake.failCreate) {
            fake.failCreate--;
            return send(413, { error: "This thought is too large to keep." });
          }
          const b = json();
          const id = `f-t${++n}`;
          fake.thoughts.set(id, { field: id, title: b.title, doc: b.field, files: new Map(), visibility: "private" });
          return send(200, { url: `${fake.url}/@${h}/${id}`, field: id });
        }
        const t = f ? fake.thoughts.get(f) : undefined;
        if (!t) return send(404, { error: "This thought is not here. It may have been taken down." });
        if (!door && call.method === "DELETE") return fake.thoughts.delete(f!), send(204);
        if (door === "files" && sub === "check" && call.method === "POST") {
          const list = json().files as Array<{ assetId: string; sha256: string }>;
          return send(200, { need: list.filter((x) => t.files.get(x.assetId) !== x.sha256).map((x) => x.assetId) });
        }
        if (door === "files" && sub && call.method === "PUT") {
          const id = decodeURIComponent(sub);
          const left = fake.failPut.get(id) ?? 0;
          if (left > 0) return fake.failPut.set(id, left - 1), send(500, { error: "Something broke." });
          if (sha(call.body) !== req.headers["x-sha256"]) return send(400, { error: "The bytes do not match x-sha256." });
          t.files.set(id, sha(call.body));
          return send(204);
        }
        if (door === "visibility" && call.method === "POST") {
          t.visibility = json().visibility;
          return send(200, { public: t.visibility === "public", visibility: t.visibility });
        }
        if (door === "links" && call.method === "POST") return send(200, { role: "view", url: `${fake.url}/@${h}/${f}?k=${"s".repeat(43)}` });
        return send(404, { error: "There is no door here." });
      }
      m = /^\/api\/f\/([a-z0-9-]+)\/([a-z0-9-]+)(?:\/(thought))?$/.exec(p);
      if (m) {
        const [, h, s, door] = m;
        if (who !== h || h !== "tink") return send(401, { error: "This needs the owner's key." });
        const page = fake.pages.get(s!);
        if (!page) return send(404, { error: "This thought is not here. It may have been taken down." });
        if (!door && call.method === "DELETE") return fake.pages.delete(s!), send(204);
        if (door === "thought" && call.method === "POST") {
          const b = json();
          let t = b.to ? fake.thoughts.get(b.to) : undefined;
          if (b.to && !t) return send(404, { error: "This thought is not here." });
          if (!t) {
            const id = `f-p${++n}`;
            t = { field: id, title: s!, doc: { cards: [] }, files: new Map(), visibility: "private" };
            fake.thoughts.set(id, t);
          }
          const todo = [...page.files].filter(([id, h2]) => t!.files.get(id) !== h2);
          for (const [id, h2] of todo.slice(0, 2)) t.files.set(id, h2);
          return send(200, { url: `${fake.url}/@${h}/${t.field}`, field: t.field, files: page.files.size, left: Math.max(0, todo.length - 2) });
        }
      }
      send(404, { error: "There is no door here." });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  fake.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  fake.reset = () => {
    fake.calls.length = 0;
    fake.sessions.clear();
    fake.thoughts.clear();
    fake.pages.clear();
    fake.failPut.clear();
    fake.failCreate = 0;
  };
  fake.close = () => new Promise<void>((r) => (server.closeAllConnections(), server.close(() => r())));
  return fake;
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "tk-post-"));
const png = (i: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(200 + i)]);

/** A Field with a note and n pictures. */
function fieldWith(store: FieldStore, n: number): { id: string; assets: string[] } {
  const { id } = store.createField("Week notes");
  store.putCard(id, { text: "# Week\nWhat happened.", x: 0, y: 0 });
  const assets: string[] = [];
  for (let i = 0; i < n; i++) assets.push(store.uploadAsset(id, { filename: `p${i}.png`, mimeType: "image/png", buffer: png(i), x: 300 * i, y: 300 }).asset.assetId);
  return { id, assets };
}

function runCli(args: string[], env: Record<string, string> = {}): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [binPath, ...args], { env: { ...process.env, TINKING_KEY: "", ...env } }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

describe("tinking post (contract section 59)", () => {
  let fake: Fake;
  before(async () => {
    fake = await startFake();
  });
  after(async () => {
    await fake.close();
  });
  beforeEach(() => fake.reset());

  it("makes an editable thought from a Field with its files, says what it made, and ends the session it made", async () => {
    const dir = tmp();
    await login(dir, { key: KEY, api: fake.url });
    const store = new FieldStore(dir);
    const { id, assets } = fieldWith(store, 3);
    const lines = await postCommand(store, dir, id, {});
    const t = [...fake.thoughts.values()][0]!;
    assert.equal(lines[0], `An editable thought on @tink's Desk: ${fake.url}/@tink/${t.field}`);
    assert.equal(lines[1], "Private: only you can open it.");
    assert.equal(t.title, "Week notes");
    assert.deepEqual([...t.files.keys()].sort(), [...assets].sort());
    for (const a of assets) assert.equal(t.files.get(a), sha(new Uint8Array(store.getAsset(a).buffer)), "each file's bytes, by their SHA-256");
    assert.equal(t.doc.cards.length, 4, "every Tink, the pictures' too");
    assert.ok(t.doc.cards.some((c) => c.author === "user"), "the person's own Tinks go as theirs (the service keeps the authors it is sent)");
    // The session: asked for this run (six hours at most), ended at the end.
    const signIn = fake.calls.filter((c) => c.path === "/api/key");
    assert.equal(signIn.length, 1);
    assert.equal(JSON.parse(signIn[0]!.body.toString()).minutes, RUN_SESSION_MINUTES);
    assert.equal(fake.calls.filter((c) => c.path === "/api/signout").length, 1);
    assert.equal(fake.sessions.size, 0, "no session left behind");
    // Every PUT carried x-sha256; the last word of the service was "nothing needed".
    const puts = fake.calls.filter((c) => c.method === "PUT");
    assert.equal(puts.length, 3);
    assert.ok(puts.every((c) => c.headers["x-sha256"] === sha(c.body)));
    // The key never travels past the sign-in.
    assert.ok(fake.calls.filter((c) => c.path !== "/api/key" && c.path !== "/api/me").every((c) => !JSON.stringify(c.headers).includes(KEY) && !c.body.toString().includes(KEY)));
  });

  it("resumes: a file that does not go up stops it with where it is; the same command sends only what is missing; the session ends both times", async () => {
    const dir = tmp();
    await login(dir, { key: KEY, api: fake.url });
    const store = new FieldStore(dir);
    const { id, assets } = fieldWith(store, 5);
    fake.failPut.set(assets[3]!, 3); // three tries, all fail
    await assert.rejects(postCommand(store, dir, id, {}), (e: Error) => {
      assert.match(e.message, /Something broke\. Not finished: http:\/\/127\.0\.0\.1:\d+\/@tink\/f-t\d+ is there without all its files\. Run the same command again to send the rest\./);
      return true;
    });
    assert.equal(fake.sessions.size, 0, "ended on failure too");
    const t = [...fake.thoughts.values()][0]!;
    assert.equal(t.files.has(assets[3]!), false);
    fake.calls.length = 0;
    const lines = await postCommand(store, dir, id, {});
    assert.equal(lines[0], `An editable thought on @tink's Desk: ${fake.url}/@tink/${t.field}`);
    assert.equal(fake.thoughts.size, 1, "the same thought, not a second");
    assert.deepEqual(fake.calls.filter((c) => c.method === "PUT").map((c) => decodeURIComponent(c.path.split("/").pop()!)), [assets[3]]);
    assert.equal(t.files.size, 5);
    assert.equal(fake.sessions.size, 0);
    // Once finished: the same command says where it is; --new makes another.
    const again = await postCommand(store, dir, id, {});
    assert.equal(again[0], `Already an editable thought on @tink's Desk: ${fake.url}/@tink/${t.field}`);
    assert.equal(fake.thoughts.size, 1);
    await postCommand(store, dir, id, { again: true });
    assert.equal(fake.thoughts.size, 2);
    assert.equal(fake.sessions.size, 0);
  });

  it("a Field changed before its thought was finished: the unfinished thought goes and a new one is made of it as it is", async () => {
    const dir = tmp();
    await login(dir, { key: KEY, api: fake.url });
    const store = new FieldStore(dir);
    const { id, assets } = fieldWith(store, 2);
    fake.failPut.set(assets[1]!, 3);
    await assert.rejects(postCommand(store, dir, id, {}));
    const first = [...fake.thoughts.keys()][0]!;
    store.putCard(id, { text: "One more thing", x: 0, y: 600 });
    await postCommand(store, dir, id, {});
    assert.equal(fake.thoughts.has(first), false);
    assert.equal(fake.thoughts.size, 1);
    assert.equal([...fake.thoughts.values()][0]!.doc.cards.length, 4);
  });

  it("who can see it: link makes a view link and prints it; public; a refused creation still ends the session", async () => {
    const dir = tmp();
    await login(dir, { key: KEY, api: fake.url });
    const store = new FieldStore(dir);
    const { id } = fieldWith(store, 1);
    const l = await postCommand(store, dir, id, { visibility: "link" });
    assert.match(l[1]!, /^Link only: whoever has this link can open it: http:\/\/127\.0\.0\.1:\d+\/@tink\/f-t\d+\?k=s{43}$/);
    assert.equal([...fake.thoughts.values()][0]!.visibility, "invite");
    const p = await postCommand(store, dir, id, { visibility: "public", again: true });
    assert.equal(p[1], "Public: anyone can open it.");
    fake.failCreate = 1;
    await assert.rejects(postCommand(store, dir, id, { again: true }), /too large to keep/);
    assert.equal(fake.sessions.size, 0);
    await assert.rejects(postCommand(store, dir, id, { visibility: "everyone" as never }), /Usage: tinking post/);
  });

  it("signed in by name and password: that session is the person's own, used and never ended", async () => {
    const dir = tmp();
    await loginWithPassword(dir, { name: "ann", password: PASSWORD, api: fake.url });
    const store = new FieldStore(dir);
    const { id } = fieldWith(store, 1);
    const lines = await postCommand(store, dir, id, {});
    assert.match(lines[0]!, /^An editable thought on @ann's Desk: /);
    assert.equal(fake.calls.filter((c) => c.path === "/api/key" || c.path === "/api/signout").length, 0);
    assert.equal(fake.sessions.size, 1);
  });

  it("a fixed page of the account's: copied by the service a batch at a time, kept unless --remove-page; what does not carry over is said", async () => {
    const dir = tmp();
    await login(dir, { key: KEY, api: fake.url });
    fake.pages.set("trip", { files: new Map(Array.from({ length: 5 }, (_, i) => [`${"a".repeat(9)}${i}-p${i}.png`, sha(png(i))])) });
    const store = new FieldStore(dir);
    const lines = await postCommand(store, dir, `${fake.url}/@tink/trip`, {});
    const t = [...fake.thoughts.values()][0]!;
    assert.deepEqual(lines, [
      `An editable thought on @tink's Desk: ${fake.url}/@tink/${t.field}`,
      "Private: only you can open it.",
      "Not carried over from the fixed page: its upvotes, its comments and its address.",
      `The fixed page stays at ${fake.url}/@tink/trip (--remove-page takes it down).`,
    ]);
    assert.equal(t.files.size, 5);
    assert.equal(fake.calls.filter((c) => c.path === "/api/f/tink/trip/thought").length, 3, "a batch a request, with { to } after the first");
    assert.ok(fake.pages.has("trip"));
    // Again: where it is; --remove-page takes the page down.
    const again = await postCommand(store, dir, `${fake.url}/@tink/trip`, { removePage: true });
    assert.equal(again[0], `Already an editable thought on @tink's Desk: ${fake.url}/@tink/${t.field}`);
    assert.equal(again.at(-1), `The fixed page is taken down: ${fake.url}/@tink/trip shows nothing now.`);
    assert.equal(fake.pages.has("trip"), false);
    assert.equal(fake.thoughts.size, 1);
    assert.equal(fake.sessions.size, 0);
    // Someone else's page, another service, no such page: refused plainly, before anything is made.
    fake.calls.length = 0;
    await assert.rejects(postCommand(store, dir, `${fake.url}/@anna/trip`, {}), /That page is @anna's/);
    await assert.rejects(postCommand(store, dir, "https://tinking.app/@tink/trip", {}), /That page is on tinking\.app/);
    assert.equal(fake.calls.length, 0);
    await assert.rejects(postCommand(store, dir, `${fake.url}/@tink/nothing`, {}), /There is no fixed page at/);
    assert.equal(fake.sessions.size, 0);
  });

  it("the CLI: post prints the line, progress goes to stderr; publish says it makes a fixed page; help names both", async () => {
    const dir = tmp();
    await login(dir, { key: KEY, api: fake.url });
    const store = new FieldStore(dir);
    const { id } = fieldWith(store, 12);
    const r = await runCli(["post", id, "--data-dir", dir]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^An editable thought on @tink's Desk: http:\/\/127\.0\.0\.1:\d+\/@tink\/f-t\d+\nPrivate: only you can open it\.\n$/);
    assert.match(r.stderr, /Sent 10 of 12 files .*\nSent 12 of 12 files/);
    assert.equal(fake.sessions.size, 0);
    const bad = await runCli(["post", id, "--visibility", "--data-dir", dir]);
    assert.equal(bad.code, 1);
    assert.match(bad.stderr, /Usage: tinking post/);
    const help = await runCli(["--help"]);
    assert.match(help.stdout, /tinking post <field> .*An editable thought on your Desk/);
    assert.match(help.stdout, /tinking publish <field> .*A fixed page at a link, shown as sent and not editable in the app \(an editable thought: tinking post\)/);
    assert.match(help.stdout, /An editable thought: .* Made by `tinking post`\.\n {2}A fixed page: .* Made by `tinking publish`\./);
  });
});

describe("tinking publish says what it makes", () => {
  it("one line: a fixed page, not editable in the app", async () => {
    // The publishing doors of the fake in cloud.test.ts are not needed: publish's own line is printed after its answer.
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        res.writeHead(req.url === "/api/me" ? 200 : req.url?.endsWith("/files/check") ? 200 : 200, { "content-type": "application/json" });
        res.end(JSON.stringify(req.url === "/api/me" ? { handle: "tink" } : req.url?.endsWith("/files/check") ? { need: [] } : { url: "x" }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const dir = tmp();
      await login(dir, { key: KEY, api: url });
      const store = new FieldStore(dir);
      const { id } = store.createField("plans");
      store.putCard(id, { text: "A note", x: 0, y: 0 });
      const r = await runCli(["publish", id, "--data-dir", dir]);
      assert.equal(r.code, 0, r.stderr);
      assert.match(r.stdout, new RegExp(`\\nA fixed page, not editable in the app: ${url.replace(/[.]/g, "\\.")}/@tink/plans\\n$`));
      assert.ok(publish);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
