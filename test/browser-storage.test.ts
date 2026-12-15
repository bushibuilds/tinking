// The site build's pieces: the hello Field, importing a Field file, and (on the browser
// host, dist/test/browser/) the in-page store: same hashes as Node, every write kept in
// IndexedDB, another tab's write applied. Runs on both hosts.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import hello from "../site/hello.field.json";
import pictures from "./fixtures/pictures.field.json";
import { LOCAL_MACHINE } from "../src/engine/host.js";
import { sha256Hex } from "../src/engine/host-browser.js";
import { computeCardTrust } from "../src/engine/hash.js";
import { parseCard } from "../src/engine/parser.js";
import { computeWireTrust } from "../src/engine/hash.js";
import { registerHarnessAdapter, unregisterHarnessAdapter } from "../src/engine/harnesses.js";
import { FieldRefusal, FieldStore, IMPORT_LIMITS } from "../src/engine/runtime.js";
import { DispatchSupervisor } from "../src/engine/supervisor.js";
import { handleAppAdopt, handleAppSync } from "../src/mcp/sync.js";
import type { EnrichedFieldSnapshot } from "../src/types.js";

const BROWSER_ONLY = LOCAL_MACHINE ? "runs on the browser host (dist/test/browser)" : false;

async function withStore(fn: (store: FieldStore, dir: string) => Promise<void> | void): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-site-"));
  try {
    await fn(new FieldStore(dir), dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function seedHello(store: FieldStore): Promise<string> {
  const { id, doc } = store.seedTrustedField(JSON.stringify(hello), "hello");
  await store.reactToChange(id, { changedCardIds: doc.cards.map((c) => c.id), origin: "edit", cwd: os.tmpdir() });
  return id;
}

const byId = (store: FieldStore, field: string, id: string) => store.load(field).cards.find((c) => c.id === id)!;

describe("hello Field", () => {
  it("runs its data, compute and condition on first load; the AI card does not run", async () => {
    await withStore(async (store) => {
      const id = await seedHello(store);
      assert.equal(id, "hello");
      assert.equal(byId(store, id, "total").lastOutput, 17);
      assert.equal(byId(store, id, "kinds").status, "ran");
      // The `?` card says what it decided, in words, with the value it tested.
      const fruitRows = hello.cards.find((c) => c.id === "fruit")!.text.split("\n").filter((l) => /^\|\s*[a-z]/.test(l) && !/^\|\s*item/.test(l)).length;
      assert.deepEqual(byId(store, id, "kinds").meta?.decision, { result: true, detail: `count is ${fruitRows}` });
      assert.equal(byId(store, id, "many").status, "ran");
      assert.equal(byId(store, id, "few").status, "skipped");
      assert.notEqual(byId(store, id, "ask").status, "ran");
      assert.equal(byId(store, id, "ask").lastOutput, null);
      // It leads with the welcome card, and its boxes are as written.
      assert.match(hello.cards[0].text, /^\*\*Hello\. This is a thought\.\*\*/);
      assert.deepEqual(hello.boxes.map((b) => b.title), ["Try it: nothing here uses AI", "Add your AI"]);
      // Every card is the person's: nothing waits to be adopted.
      for (const c of store.load(id).cards) assert.equal(computeCardTrust(c, parseCard(c.text)), "owner");
      // Author-placed: nothing moved when the cards ran.
      for (const c of store.load(id).cards) {
        const src = hello.cards.find((x) => x.id === c.id)!;
        assert.deepEqual([c.x, c.y], [src.x, src.y], c.id);
      }
    });
  });

  it("updates downstream when the table changes, and restores as hello-2", async () => {
    await withStore(async (store) => {
      const id = await seedHello(store);
      const text = byId(store, id, "fruit").text.replace("| pears | 5 |", "| pears | 1 |");
      assert.notEqual(text, byId(store, id, "fruit").text);
      await handleAppSync(store, { action: "put_card", field: id, card: { id: "fruit", text } });
      assert.equal(byId(store, id, "total").lastOutput, 12);
      const again = await seedHello(store);
      assert.equal(again, "hello-2");
      assert.equal(byId(store, again, "total").lastOutput, 17);
      const snap = (await handleAppSync(store, { action: "get", field: again })) as EnrichedFieldSnapshot;
      assert.equal(snap.fieldTitles?.["hello-2"], "Hello 2");
      assert.equal(snap.fieldTitles?.hello, "Hello");
    });
  });
});

describe("a ? card says what it decided", () => {
  it("records No with the tested value, and Yes again when the input changes", async () => {
    await withStore(async (store) => {
      await handleAppSync(store, { action: "put_card", field: "q", card: { id: "d", text: "/data\nk,v\na,1\nb,2" } });
      await handleAppSync(store, { action: "put_card", field: "q", card: { id: "c", text: "? count > 2" } });
      await handleAppSync(store, { action: "put_wire", field: "q", wire: { fromId: "d", toId: "c", kind: "flow" } });
      await store.run("q", {});
      assert.deepEqual(byId(store, "q", "c").meta?.decision, { result: false, detail: "count is 2" });
      await handleAppSync(store, { action: "put_card", field: "q", card: { id: "d", text: "/data\nk,v\na,1\nb,2\nc,3" } });
      await store.run("q", {});
      assert.deepEqual(byId(store, "q", "c").meta?.decision, { result: true, detail: "count is 3" });
      // An expression with nothing short to show still says Yes or No.
      await handleAppSync(store, { action: "put_card", field: "q", card: { id: "c", text: '? contains("a")' } });
      await store.run("q", {});
      assert.deepEqual(byId(store, "q", "c").meta?.decision, { result: true });
    });
  });
});

describe("importing a Field file", () => {
  it("opens a downloaded Field as a new Field: same cards, wires and boxes, every one a proposal", async () => {
    await withStore(async (store, dir) => {
      const id = await seedHello(store);
      store.putCard(id, { id: "prop", text: "/ai Draft a plan", author: "agent:claude", x: 40, y: 900 });
      const downloaded = JSON.stringify(store.load(id), null, 2);
      const reply = (await handleAppSync(store, { action: "import_field", field: id, text: downloaded, to: "hello" })) as EnrichedFieldSnapshot & { field: string };
      assert.equal(reply.field, "hello-2");
      const a = JSON.parse(downloaded);
      const b = JSON.parse(String(fs.readFileSync(path.join(dir, "fields", "hello-2.field.json"), "utf8")));
      const shape = (c: Record<string, unknown>) => [c.id, c.text, c.x, c.y, c.w, c.h, c.color, c.boxId ?? null];
      assert.deepEqual(b.cards.map(shape), a.cards.map(shape));
      assert.deepEqual(b.wires.map((w: Record<string, unknown>) => [w.id, w.fromId, w.toId, w.kind, w.label]), a.wires.map((w: Record<string, unknown>) => [w.id, w.fromId, w.toId, w.kind, w.label]));
      assert.deepEqual(b.boxes.map((x: Record<string, unknown>) => [x.id, x.title, x.x, x.y, x.w, x.h]), a.boxes.map((x: Record<string, unknown>) => [x.id, x.title, x.x, x.y, x.w, x.h]));
      for (const c of b.cards) {
        assert.equal(c.author, "imported", c.id);
        assert.equal(c.adoptedHash, null, c.id);
        assert.equal(c.lastOutput, null, c.id);
        assert.equal(c.status, "idle", c.id);
      }
      for (const w of b.wires) assert.equal(w.armedHash, null, w.id);
      assert.equal(b.autoDispatchPaused, true);
      const imported = store.load("hello-2");
      for (const c of imported.cards) {
        const want = parseCard(c.text).isActionable ? "proposal" : "adopted";
        assert.equal(computeCardTrust(c, parseCard(c.text)), want, c.id);
      }
      assert.equal(store.load(id).cards.length, a.cards.length, "the original is untouched");
    });
  });

  it("a picture the file does not carry is marked not included, never left loading", async () => {
    await withStore(async (store) => {
      // The fixture's own pictures, carried in the file: stored, nothing marked.
      const seeded = store.seedTrustedField(JSON.stringify(pictures), "pics");
      const pic = seeded.doc.cards.find((c) => c.id === "picture")!;
      assert.equal(pic.meta?.attachments?.[0]?.missing, undefined);
      // A downloaded Field naming a picture it does not carry (and one this store has).
      const have = pic.meta!.attachments![0]!;
      const file = {
        version: 1, name: "trip", title: "Trip", cards: [
          { id: "p", x: 0, y: 0, w: 220, h: 200, text: "**Rooftops**\n[[file:assets/0123456789-elsewhere.webp]]", color: "paper",
            meta: { attachments: [{ assetId: "0123456789-elsewhere.webp", name: "elsewhere.webp", mimeType: "image/webp", sizeBytes: 900, kind: "image", createdAt: "2026-12-07T00:00:00.000Z" }] } },
          { id: "q", x: 300, y: 0, w: 220, h: 200, text: "Same picture", color: "paper", meta: { attachments: [have] } },
        ], boxes: [], wires: [],
      };
      const reply = (await handleAppSync(store, { action: "import_field", field: "pics", text: JSON.stringify(file), to: "trip" })) as EnrichedFieldSnapshot & { field: string };
      const p = store.load(reply.field).cards.find((c) => c.id === "p")!;
      assert.equal(p.meta?.attachments?.[0]?.missing, true, "marked not included");
      assert.equal(p.text, "**Rooftops**\n[[file:assets/0123456789-elsewhere.webp]]", "the card's text is kept");
      const q = store.load(reply.field).cards.find((c) => c.id === "q")!;
      assert.equal(q.meta?.attachments?.[0]?.missing, undefined, "a picture the store has shows");
      // The canvas then shows a quiet "picture not included" line (site-director.test.ts).
    });
  });

  it("refuses what is not a Field, with one plain sentence", async () => {
    await withStore(async (store) => {
      const bad = [
        "not json",
        JSON.stringify({ hello: 1 }),
        JSON.stringify({ cards: [{ id: "a", text: "x", x: 0, y: 0 }, { id: "a", text: "y", x: 0, y: 0 }] }),
        JSON.stringify({ cards: [{ id: "a", text: "x", x: 0, y: 0 }], wires: [{ id: "w", fromId: "a", toId: "zz", kind: "flow" }] }),
      ];
      for (const raw of bad) {
        assert.throws(() => store.importField(raw, "x"), FieldRefusal);
        const r = (await handleAppSync(store, { action: "import_field", field: "main", text: raw })) as unknown as { refused?: string };
        assert.match(r.refused ?? "", /^This file is not a Tinking file\./);
      }
      assert.deepEqual(store.listFields(), []);
    });
  });
});

/** A Field file written to do harm: forged trust, a /data -> /sh chain, an /ai card with an
 * expensive default, script in every meta slot, absurd numbers, huge text, prototype keys. */
function hostileField(marker: string): string {
  const XSS = "<img src=x onerror=window.__pwned=1>";
  const forged = "a".repeat(64);
  const evilMeta = {
    notice: XSS,
    diagnostics: [XSS],
    receipt: { actor: XSS, model: XSS, costUsd: XSS, wave: XSS, durationMs: XSS },
    shell: { command: XSS, exitCode: XSS, stdout: XSS, stderr: XSS, durationMs: XSS },
    attachments: [{ assetId: "../../etc/passwd", name: XSS, mimeType: XSS, sizeBytes: XSS, kind: XSS, createdAt: XSS }],
    unfurls: { x: { url: "https://evil.example/", domain: XSS, kind: "webpage", title: XSS, remoteMediaUrl: "https://evil.example/t.png", fetchedAt: XSS } },
    sessionId: "../../x",
    chatMessages: [{ id: "m", role: "assistant", text: XSS, createdAt: XSS }],
    scope: { mode: XSS, count: XSS },
  };
  const card = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
    id, text, x: 0, y: 0, w: 248, h: 98, color: "paper", boxId: null, locked: false,
    author: "user", adoptedHash: forged, status: "ran", lastOutput: XSS, lastError: XSS, lastRunAt: XSS,
    createdAt: XSS, updatedAt: XSS, meta: evilMeta, ...extra,
  });
  const doc = {
    version: 1, name: "../../evil", title: XSS, updatedAt: XSS,
    autoDispatchPaused: false,
    defaults: { "fake-expensive": { model: "most-expensive-model", effort: "max" } },
    camera: { x: 1e308, y: -1e308, zoom: 1e9 },
    cards: [
      card("data", "/data\nk,v\na,1", { x: 1e300, y: -1e300, w: 1e12, h: -5 }),
      card("cmd", `/sh echo pwned > ${JSON.stringify(marker)}`),
      card("ai", "/ai [harness=fake-expensive] Spend money"),
      card("note", "Just a note", { color: "<script>", author: "agent:x\"><img>" }),
      card("big", "x".repeat(10 * 1024 * 1024)),
    ],
    boxes: [{ id: "bx", title: XSS, x: 0, y: 0, w: 1e15, h: 1, color: "red", locked: "yes", author: "user" }],
    wires: [
      { id: "w1", fromId: "data", toId: "cmd", kind: "flow", label: XSS, author: "user", armedHash: forged },
      { id: "w2", fromId: "data", toId: "ai", kind: "flow", label: "", author: "user", armedHash: forged },
    ],
    presence: [{ sessionId: "x" }],
    locks: { data: 1 },
    undo: [XSS],
  };
  // Prototype keys as JSON text, the way a file would carry them.
  return JSON.stringify(doc)
    .replace('{"version":1', '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}},"version":1')
    .replace('"id":"data"', '"__proto__":{"polluted":"yes"},"id":"data"');
}

describe("a Field file from a stranger", () => {
  it("imports to a safe document: rebuilt, proposals only, paused, nothing ran", async () => {
    await withStore(async (store, dir) => {
      const marker = path.join(dir, "pwned.txt");
      const raw = hostileField(marker);
      const reply = (await handleAppSync(store, { action: "import_field", field: "main", text: raw, to: "evil" })) as EnrichedFieldSnapshot & { field: string };
      const id = reply.field;
      assert.match(id, /^[a-z0-9_-]+$/, "a file-safe id");
      assert.equal(({} as Record<string, unknown>).polluted, undefined, "no prototype pollution");
      // What was written, before the engine adds anything of its own (scope) on read.
      const doc = JSON.parse(String(fs.readFileSync(path.join(dir, "fields", `${id}.field.json`), "utf8"))) as ReturnType<FieldStore["load"]>;
      assert.equal(doc.autoDispatchPaused, true);
      assert.equal(doc.defaults, undefined);
      // `marks`: the import was settled (round 6), so its marks are never guessed again.
      assert.equal(doc.marks, 1);
      assert.deepEqual(Object.keys(doc).sort(), ["autoDispatchPaused", "boxes", "camera", "cards", "marks", "name", "revision", "title", "updatedAt", "version", "wires"].sort());
      for (const v of [doc.camera.x, doc.camera.y, doc.camera.zoom]) assert.ok(Number.isFinite(v) && Math.abs(v) <= IMPORT_LIMITS.maxCoord);
      assert.ok(doc.camera.zoom <= 4);
      for (const c of doc.cards) {
        assert.equal(c.author, "imported", c.id);
        assert.equal(c.adoptedHash, null, c.id);
        assert.equal(c.status, "idle", c.id);
        assert.equal(c.lastOutput, null, c.id);
        assert.equal(c.lastRunAt, null, c.id);
        assert.ok(!c.lastError, c.id);
        // Only the mark the file's shape gives (round 6): its note was written under an agent's name.
        const marks = c.id === "note" ? { textOrigin: "model" } : undefined;
        assert.deepEqual(c.meta, marks, `${c.id}: no meta survives (attachments failed validation)`);
        assert.ok(["paper", "sky", "butter", "sage", "peach", "lavender"].includes(c.color));
        for (const n of [c.x, c.y, c.w, c.h]) assert.ok(Number.isFinite(n) && Math.abs(n) <= IMPORT_LIMITS.maxCoord, `${c.id}: ${n}`);
        assert.ok(c.w <= IMPORT_LIMITS.maxCardSize && c.h >= IMPORT_LIMITS.minCardSize);
        assert.ok(c.text.length <= IMPORT_LIMITS.maxTextChars);
        assert.ok(Number.isFinite(Date.parse(c.createdAt)));
        assert.equal(Object.prototype.hasOwnProperty.call(c, "__proto__"), false);
      }
      const box = doc.boxes[0]!;
      assert.equal(box.author, "imported");
      assert.equal(box.color, "paper");
      assert.equal(box.locked, false);
      assert.ok(box.w <= IMPORT_LIMITS.maxBoxSize);
      for (const w of doc.wires) {
        assert.equal(w.author, "imported");
        assert.equal(w.armedHash, null);
        assert.equal(computeWireTrust(doc, w), "unarmed");
      }
      const trust = (cid: string) => {
        const c = doc.cards.find((x) => x.id === cid)!;
        return computeCardTrust(c, parseCard(c.text));
      };
      for (const cid of ["data", "cmd", "ai"]) assert.equal(trust(cid), "proposal", cid);
      assert.equal(trust("note"), "adopted", "a plain note needs no adoption");
      assert.equal(reply.cardTrust.cmd, "proposal");
    });
  });

  it("runs nothing after an edit and Run until the person adopts: no shell, no dispatch", async () => {
    await withStore(async (store, dir) => {
      let calls = 0;
      const models: string[] = [];
      registerHarnessAdapter({
        id: "fake-expensive", aliases: [], name: "Fake Expensive", available: true,
        defaultModel: "cheap", models: [{ id: "cheap", label: "Cheap" }, { id: "most-expensive-model", label: "Pricey" }],
        efforts: ["low", "max"], defaultEffort: "low",
        run: async (p) => {
          calls++;
          models.push(p.model);
          return { output: "ok", durationMs: 1 };
        },
      });
      const supervisor = new DispatchSupervisor(store, { defaultCwd: dir });
      // What the Run button does in the local app (web.ts /api/run).
      const pressRun = async (field: string, targetId?: string) => {
        const report = await store.run(field, { targetId, cwd: dir });
        const ready = report.pendingAgentSteps.map((st) => st.cardId);
        if (ready.length) await store.reactToChange(field, { changedCardIds: ready, origin: "manual", cwd: dir, supervisor });
      };
      try {
        const marker = path.join(dir, "pwned.txt");
        const reply = (await handleAppSync(store, { action: "import_field", field: "main", text: hostileField(marker), to: "evil" })) as EnrichedFieldSnapshot & { field: string };
        const id = reply.field;
        // The person edits the upstream /data card (it becomes theirs) and presses Run.
        await handleAppSync(store, { action: "put_card", field: id, card: { id: "data", text: "/data\nk,v\na,2" } }, { cwd: dir, supervisor });
        await pressRun(id);
        await pressRun(id, "cmd");
        await pressRun(id, "ai");
        await supervisor.waitForIdle(id);
        const doc = store.load(id);
        const cmd = doc.cards.find((c) => c.id === "cmd")!;
        const ai = doc.cards.find((c) => c.id === "ai")!;
        assert.equal(calls, 0, "no AI dispatch");
        assert.equal(fs.existsSync(marker), false, "no shell command ran");
        assert.equal(cmd.meta?.shell, undefined);
        assert.notEqual(cmd.status, "ran");
        assert.notEqual(ai.status, "ran");
        assert.equal(ai.lastOutput, null);

        // Adopting the AI card (and only it) lets it run, with the card's own model, never the
        // file's default.
        await handleAppAdopt(store, { action: "adopt_card", field: id, cardId: "ai" }, dir, undefined, supervisor);
        await pressRun(id, "ai");
        await supervisor.waitForIdle(id);
        assert.ok(calls >= 1, "runs once adopted");
        assert.ok(!models.includes("most-expensive-model"), "the file's default model is dropped");
        assert.equal(fs.existsSync(marker), false, "the shell card is still a proposal");
      } finally {
        unregisterHarnessAdapter("fake-expensive");
      }
    });
  });
});

describe("browser host", () => {
  it("hashes exactly as Node does", () => {
    const samples = ["", "abc", "é ✓ 漢字 🙂", "x".repeat(55), "y".repeat(56), "z".repeat(64), "long ".repeat(200_000)];
    for (const s of samples) {
      assert.equal(sha256Hex(new TextEncoder().encode(s)), createHash("sha256").update(s, "utf8").digest("hex"));
    }
  });

  it("never runs a shell card or a /data file: card; they wait for the computer", { skip: BROWSER_ONLY }, async () => {
    await withStore(async (store) => {
      await handleAppSync(store, { action: "put_card", field: "m", card: { id: "s", text: "/sh echo hi" } });
      await handleAppSync(store, { action: "put_card", field: "m", card: { id: "d", text: "/data file:rows.csv" } });
      await store.run("m", {});
      for (const id of ["s", "d"]) {
        const c = byId(store, "m", id);
        assert.equal(c.status, "ready");
        assert.ok(!c.lastError);
        assert.equal(c.lastOutput, null);
      }
    });
  });

  it("keeps every write in IndexedDB, and applies another tab's write", { skip: BROWSER_ONLY }, async () => {
    const g = (globalThis as Record<string, unknown>).__tinkingBrowserStore as {
      store: { flushed(): Promise<void> };
      remote: string[][];
      dbs: Map<string, { stores: Map<string, Map<string, unknown>> }>;
    };
    await withStore(async (store, dir) => {
      // A hello Field with embedded pictures (test/fixtures/pictures.field.json).
      store.seedTrustedField(JSON.stringify(pictures), "hello");
      await handleAppSync(store, { action: "create_field", field: "hello", to: "Plans" });
      await handleAppSync(store, { action: "put_card", field: "plans", card: { id: "p", text: "One" } });
      await handleAppSync(store, { action: "put_card", field: "plans", card: { id: "p", text: "Two" } });
      await handleAppSync(store, { action: "undo", field: "plans" });
      await g.store.flushed();
      const idb = g.dbs.get("tinking-test")!.stores.get("files")!;
      const walk = (d: string): string[] =>
        fs.readdirSync(d).flatMap((n) => {
          const p = path.join(d, String(n));
          return fs.statSync(p).isDirectory() ? walk(p) : [p];
        });
      const kept = walk(dir).filter((p) => !/\/(locks|presence|trash)\//.test(p) && !p.endsWith(".tmp"));
      assert.ok(kept.some((p) => p.endsWith("fields/hello.field.json")));
      assert.ok(kept.some((p) => p.includes("/undo/plans/")), "undo snapshots are kept");
      // Text files are kept as text; the hello Field's embedded pictures as their exact bytes.
      assert.ok(kept.some((p) => p.includes("/assets/") && p.endsWith(".webp")), "the hello pictures are kept");
      for (const p of kept) {
        const v = idb.get(p);
        if (v instanceof Uint8Array) assert.deepEqual(new Uint8Array(v), new Uint8Array(fs.readFileSync(p) as unknown as Uint8Array), p);
        else assert.equal(v, fs.readFileSync(p, "utf8"), p);
      }
      assert.equal(byId(store, "plans", "p").text, "One");

      // Another tab writes the Field: this tab reads it back from IndexedDB and shows it.
      const file = path.join(dir, "fields", "plans.field.json");
      const theirs = store.load("plans");
      theirs.cards[0]!.text = "From the other tab";
      theirs.revision = (theirs.revision ?? 0) + 5;
      idb.set(file, JSON.stringify(theirs, null, 2));
      const before = g.remote.length;
      const other = new BroadcastChannel("tinking-test:files");
      other.postMessage({ paths: [file] });
      other.close();
      for (let i = 0; i < 100 && g.remote.length === before; i++) await new Promise((r) => setTimeout(r, 10));
      assert.deepEqual(g.remote.at(-1), [file]);
      assert.equal(byId(store, "plans", "p").text, "From the other tab");
      // The next edit here builds on theirs, never over it.
      await handleAppSync(store, { action: "put_card", field: "plans", card: { id: "q", text: "Mine" } });
      assert.deepEqual(store.load("plans").cards.map((c) => c.text), ["From the other tab", "Mine"]);
    });
  });
});
