import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseCard } from "../src/engine/parser.js";
import {
  FieldStore,
  annotateCards,
  compileSubgraph,
  formatCardMetaSuffix,
  isTtlExpired,
} from "../src/engine/runtime.js";
import { DispatchSupervisor } from "../src/engine/supervisor.js";
import { registerHarnessAdapter, unregisterHarnessAdapter } from "../src/engine/harnesses.js";
import { nextTriggerAt, parseDurationMs, parseTriggerSpec } from "../src/engine/trigger.js";

test("parser extracts after, when, timeout, retries, ttl, parent, tags and duration helpers", () => {
  assert.equal(parseDurationMs("30s"), 30_000);
  assert.equal(parseDurationMs("15m"), 900_000);
  assert.equal(parseDurationMs("2h"), 7_200_000);
  assert.equal(parseDurationMs("1d"), 86_400_000);
  assert.equal(parseDurationMs("500ms"), 500);
  assert.equal(parseDurationMs("bad"), null);

  const sh = parseCard("/sh [after=card_a,card_b when=changed timeout=45s retries=2 ttl=10m parent=card_p tags=ops,daily] echo ok");
  assert.equal(sh.kind, "shell");
  assert.equal(sh.body, "echo ok");
  assert.deepEqual(sh.runOptions?.after, ["card_a", "card_b"]);
  assert.equal(sh.runOptions?.when, "changed");
  assert.equal(sh.runOptions?.timeoutMs, 45_000);
  assert.equal(sh.runOptions?.retries, 2);
  assert.equal(sh.runOptions?.ttlMs, 600_000);
  assert.equal(sh.runOptions?.parentId, "card_p");
  assert.deepEqual(sh.runOptions?.tags, ["ops", "daily"]);
  assert.ok(sh.tags.includes("ops") && sh.tags.includes("daily"));

  const ai = parseCard("/ai [mode=auto cwd=~/Developer after=card_1 retries=1 ttl=1h] Check status");
  assert.equal(ai.kind, "agent");
  assert.equal(ai.agentSpec?.mode, "auto");
  assert.equal(ai.agentSpec?.cwd, "~/Developer");
  assert.deepEqual(ai.runOptions?.after, ["card_1"]);
  assert.equal(ai.runOptions?.retries, 1);
  assert.equal(ai.runOptions?.ttlMs, 3_600_000);
});

test("paused /every trigger still computes nextFireAt and shows paused status", () => {
  const spec = parseTriggerSpec("/every 15m [paused]");
  const t0 = Date.parse("2026-06-01T10:00:00.000Z");
  assert.equal(nextTriggerAt(spec, t0), null);
  assert.equal(nextTriggerAt(spec, t0, { ignorePaused: true }), t0 + 15 * 60_000);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-prim-trig-"));
  try {
    const store = new FieldStore(dir);
    const trig = store.putCard("main", { text: "/every 15m [paused]" });
    const doc = store.load("main");
    annotateCards(doc, doc.cards, (c) => parseCard(c.text));
    const t = doc.cards.find((c) => c.id === trig.id)!;
    assert.equal(t.status, "paused");
    assert.equal(t.meta?.trigger?.paused, true);
    assert.ok(t.meta?.trigger?.nextFireAt, "paused trigger still reports nextFireAt");

    const summary = store.renderSummary(doc);
    assert.ok(summary.includes("trigger:paused"));
    assert.ok(summary.includes("next_run:"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("time, adoptedAt, runCount, lastOkAt, history, error separation, retries, when=changed, after, ttl, tags & parent", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-prim-run-"));
  try {
    const store = new FieldStore(dir);

    // 1. Proposal adoption sets adoptedAt
    const prop = store.putCard("main", { text: "/compute count", author: "agent:test" });
    assert.equal(prop.adoptedAt, undefined);
    const adopted = store.adoptCard("main", prop.id);
    assert.ok(adopted.adoptedAt, "adoptCard sets adoptedAt");

    // 2. /data -> /compute [when=changed ttl=1h] -> [after=comp]
    const data = store.putCard("main", { text: "/data\n[1, 2, 3]", tags: ["metrics"], parentId: "card_root" });
    const comp = store.putCard("main", { text: "/compute [when=changed ttl=1h] count" });
    store.putWire("main", { fromId: data.id, toId: comp.id, kind: "flow" });

    // Card chained via [after=<comp.id>] without a wire
    const chained = store.putCard("main", { text: `/sh [after=${comp.id}] echo chained-ok` });

    await store.run("main");
    let doc = store.load("main");
    const c1 = doc.cards.find((c) => c.id === comp.id)!;
    assert.equal(c1.status, "ran");
    assert.equal(c1.lastOutput, 3);
    assert.equal(c1.meta?.runCount, 1);
    assert.ok(c1.meta?.lastOkAt);
    assert.ok(c1.meta?.inputHash);
    assert.ok(c1.meta?.expiresAt);
    assert.equal(c1.meta?.history?.length, 1);

    const ch1 = doc.cards.find((c) => c.id === chained.id)!;
    assert.equal(ch1.status, "ran");
    assert.equal(ch1.lastOutput, "chained-ok");

    // Second run with unchanged input skips [when=changed]
    await store.run("main");
    doc = store.load("main");
    const c2 = doc.cards.find((c) => c.id === comp.id)!;
    assert.equal(c2.status, "skipped");
    assert.equal(c2.lastOutput, 3, "skipped run keeps previous output");
    assert.equal(c2.meta?.history?.length, 2);

    // TTL expiration marks card stale
    const futureMs = Date.now() + 2 * 3_600_000;
    const cForTtl = { ...c1, status: "ran" as const };
    assert.equal(isTtlExpired(cForTtl, parseCard(cForTtl.text), futureMs), true);

    // 3. Error kept apart from output + retries on /sh
    const sh = store.putCard("main", { text: "/sh echo good-result" });
    await store.run("main", { targetId: sh.id });
    doc = store.load("main");
    const shOk = doc.cards.find((c) => c.id === sh.id)!;
    assert.equal(shOk.status, "ran");
    assert.equal(shOk.lastOutput, "good-result");
    assert.equal(shOk.lastError, null);
    assert.equal(shOk.meta?.runCount, 1);

    // Now make /sh fail with retries=1: lastOutput must NOT be overwritten by stderr
    store.putCard("main", { id: sh.id, text: "/sh [retries=1] echo boom >&2; exit 2" });
    await store.run("main", { targetId: sh.id });
    doc = store.load("main");
    const shErr = doc.cards.find((c) => c.id === sh.id)!;
    assert.equal(shErr.status, "error");
    assert.equal(shErr.lastOutput, "good-result", "failed run never overwrites lastOutput with error");
    assert.ok(shErr.lastError?.includes("boom"));
    assert.equal(shErr.meta?.retryCount, 1);
    assert.equal(shErr.meta?.runCount, 2);
    assert.equal(shErr.meta?.history?.length, 2);

    // 4. Prompt & summary visibility (created, updated, adopted, ran, error, tags, parent, permissions)
    const aiCard = store.putCard("main", { text: "/ai [mode=auto cwd=~/Developer sees=field] Review" });
    doc = store.load("main");
    const step = compileSubgraph(doc, aiCard.id, undefined);
    assert.ok(step.promptEnvelope.includes("created:"), "prompt includes created timestamp");
    assert.ok(step.promptEnvelope.includes("tags: metrics"), "prompt includes card tags");
    assert.ok(step.promptEnvelope.includes("parent: card_root"), "prompt includes parentId");
    assert.ok(step.promptEnvelope.includes("Error: boom"), "prompt separates Error from Output");

    const suffix = formatCardMetaSuffix(doc.cards.find((c) => c.id === aiCard.id)!, parseCard(aiCard.text));
    assert.ok(suffix.includes("mode:auto"));
    assert.ok(suffix.includes("cwd:~/Developer"));

    // 5. searchFields matches tags and parentId
    const byTag = await store.searchFields("tag:metrics");
    assert.ok(byTag.some((r) => r.cardId === data.id), "searchFields finds card by tag");
    const byParent = await store.searchFields("parent:card_root");
    assert.ok(byParent.some((r) => r.cardId === data.id), "searchFields finds card by parentId");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("supervisor records blocked_permission separately from lastOutput and honors retries", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-prim-sup-"));
  let attempts = 0;
  registerHarnessAdapter({
    id: "mock-prim",
    aliases: [],
    name: "Mock Prim",
    available: true,
    defaultModel: "m1",
    models: [{ id: "m1", label: "m1" }],
    efforts: [],
    async run(params) {
      attempts++;
      if (params.prompt.includes("BLOCK_ME")) {
        return { output: "", blockedReason: "Tool permission blocked (Bash).", durationMs: 12 };
      }
      if (attempts === 1) {
        throw new Error("transient network glitch");
      }
      return { output: "recovered-ok", durationMs: 15 };
    },
  });
  try {
    const store = new FieldStore(dir);
    const sup = new DispatchSupervisor(store, { defaultCwd: dir });

    // Permission-blocked AI card gets status=blocked_permission & lastError without overwriting lastOutput
    const blocked = store.putCard("main", { text: "/ai [harness=mock-prim] BLOCK_ME" });
    await sup.enqueue("main", blocked.id, { origin: "manual", cwd: dir });
    // Wait for supervisor queue to drain
    await new Promise((r) => setTimeout(r, 150));
    let doc = store.load("main");
    const bAfter = doc.cards.find((c) => c.id === blocked.id)!;
    assert.equal(bAfter.status, "blocked_permission");
    assert.equal(bAfter.lastOutput, null);
    assert.ok(bAfter.lastError?.includes("Tool permission blocked"));
    assert.equal(bAfter.meta?.runCount, 1);
    assert.equal(bAfter.meta?.history?.[0]?.status, "blocked_permission");

    // Retries on transient error
    attempts = 0;
    const retryCard = store.putCard("main", { text: "/ai [harness=mock-prim retries=1] RETRY_ME" });
    await sup.enqueue("main", retryCard.id, { origin: "manual", cwd: dir });
    await new Promise((r) => setTimeout(r, 150));
    doc = store.load("main");
    const rAfter = doc.cards.find((c) => c.id === retryCard.id)!;
    assert.equal(rAfter.status, "ran");
    assert.equal(rAfter.lastOutput, "recovered-ok");
    assert.equal(rAfter.meta?.retryCount, 1);
    assert.equal(attempts, 2);
  } finally {
    unregisterHarnessAdapter("mock-prim");
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
