import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { MAX_CONCURRENT_DISPATCHES, MAX_WATCH_DISPATCHES_PER_EPOCH } from "../src/constants.js";
import {
  DispatchSupervisor,
  FieldStore,
  getHarnessCatalog,
  parseCard,
  registerHarnessAdapter,
  resolveAgentConfig,
  rewriteAgentCardHeader,
  unregisterHarnessAdapter,
  type HarnessRunParams,
} from "../src/engine/index.js";

function withTempStore(
  fn: (store: FieldStore, supervisor: DispatchSupervisor, dir: string) => void | Promise<void>
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-reactive-"));
  const store = new FieldStore(dir);
  const supervisor = new DispatchSupervisor(store, { defaultCwd: dir });
  return Promise.resolve()
    .then(() => fn(store, supervisor, dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

describe("Wave 6 — Reactive Self-Running Field, Harnesses, Sessions & Cost Guardrails", () => {
  it("1. Incremental Dirty-Cone Isolation: editing dataA recomputes computeA without touching sibling computeB", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      store.batch("cone", {
        author: "user",
        cards: [
          { id: "dataA", text: "/data\nk,v\na,10\nb,20" },
          { id: "computeA", text: "/compute sum v" },
          { id: "dataB", text: "/data\nk,v\na,5\nb,5" },
          { id: "computeB", text: "/compute sum v" },
        ],
        wires: [
          { fromId: "dataA", toId: "computeA", kind: "flow" },
          { fromId: "dataB", toId: "computeB", kind: "flow" },
        ],
      });

      // Seed initial state on both pipelines
      await store.reactToChange("cone", {
        changedCardIds: ["dataA", "dataB"],
        origin: "commit",
        cwd: dir,
        supervisor,
      });

      let doc = store.load("cone");
      assert.equal(doc.cards.find((c) => c.id === "computeA")!.lastOutput, 30);
      assert.equal(doc.cards.find((c) => c.id === "computeB")!.lastOutput, 10);
      const computeBLastRunAt = doc.cards.find((c) => c.id === "computeB")!.lastRunAt;
      assert.ok(computeBLastRunAt);

      // Small delay so any accidental recompute would get a different timestamp
      await new Promise((r) => setTimeout(r, 15));

      // Edit ONLY dataA
      store.putCard("cone", { id: "dataA", text: "/data\nk,v\na,100\nb,50", author: "user" });
      const res = await store.reactToChange("cone", {
        changedCardIds: ["dataA"],
        origin: "commit",
        cwd: dir,
        supervisor,
      });

      doc = store.load("cone");
      assert.equal(doc.cards.find((c) => c.id === "computeA")!.lastOutput, 150);
      assert.equal(doc.cards.find((c) => c.id === "computeB")!.lastOutput, 10);
      assert.equal(
        doc.cards.find((c) => c.id === "computeB")!.lastRunAt,
        computeBLastRunAt,
        "Sibling computeB outside dirty cone must NOT recompute"
      );
      assert.ok(!res.updatedCardIds.includes("computeB"));
    });
  });

  it("2. /sh Trust Gate: owner auto-runs, agent proposal holds, adopt runs, agent tamper re-blocks", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      // User-authored /sh auto-runs on commit
      store.putCard("sh-gate", { id: "u_sh", text: "/sh echo owner_ok", author: "user" });
      await store.reactToChange("sh-gate", {
        changedCardIds: ["u_sh"],
        origin: "commit",
        cwd: dir,
        supervisor,
      });
      let doc = store.load("sh-gate");
      assert.equal(doc.cards.find((c) => c.id === "u_sh")!.status, "ran");
      assert.equal(doc.cards.find((c) => c.id === "u_sh")!.lastOutput, "owner_ok");

      // Agent-authored /sh stays blocked_trust
      store.putCard("sh-gate", { id: "a_sh", text: "/sh echo agent_v1", author: "agent:claude" });
      await store.reactToChange("sh-gate", {
        changedCardIds: ["a_sh"],
        origin: "commit",
        cwd: dir,
        supervisor,
      });
      doc = store.load("sh-gate");
      assert.equal(doc.cards.find((c) => c.id === "a_sh")!.status, "blocked_trust");
      assert.equal(doc.cards.find((c) => c.id === "a_sh")!.lastOutput, null);

      // Adopting runs it
      store.adoptCard("sh-gate", "a_sh");
      await store.reactToChange("sh-gate", {
        changedCardIds: ["a_sh"],
        origin: "adopt",
        cwd: dir,
        supervisor,
      });
      doc = store.load("sh-gate");
      assert.equal(doc.cards.find((c) => c.id === "a_sh")!.status, "ran");
      assert.equal(doc.cards.find((c) => c.id === "a_sh")!.lastOutput, "agent_v1");

      // Editing text under agent authorship reverts to changed_since_adopted and blocks
      store.putCard("sh-gate", { id: "a_sh", text: "/sh echo tampered", author: "agent:claude" });
      await store.reactToChange("sh-gate", {
        changedCardIds: ["a_sh"],
        origin: "commit",
        cwd: dir,
        supervisor,
      });
      doc = store.load("sh-gate");
      assert.equal(doc.cards.find((c) => c.id === "a_sh")!.status, "blocked_trust");
      assert.notEqual(doc.cards.find((c) => c.id === "a_sh")!.lastOutput, "tampered");
    });
  });

  it("3. Agent Proposals Do Not Self-Trigger: agent-authored /claude card stays blocked_trust with 0 dispatches", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      let calls = 0;
      registerHarnessAdapter({
        id: "mock-prop",
        aliases: [],
        name: "Mock Prop",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async () => {
          calls++;
          return { output: "should-not-run", durationMs: 1 };
        },
      });
      try {
        store.putCard("prop", {
          id: "p_claude",
          text: "/claude [model=haiku effort=low] Summarize workspace",
          author: "agent:host",
        });
        store.putCard("prop", {
          id: "p_mock",
          text: "/ai [harness=mock-prop] Do work",
          author: "agent:host",
        });
        const res = await store.reactToChange("prop", {
          changedCardIds: ["p_claude", "p_mock"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("prop");

        const doc = store.load("prop");
        assert.equal(doc.cards.find((c) => c.id === "p_claude")!.status, "blocked_trust");
        assert.equal(doc.cards.find((c) => c.id === "p_mock")!.status, "blocked_trust");
        assert.equal(res.dispatchedCardIds.length, 0);
        assert.equal(calls, 0);
      } finally {
        unregisterHarnessAdapter("mock-prop");
      }
    });
  });

  it("4. Upstream Change -> STALE on flow wire vs auto-run on watch wire + watch cycle epoch cap", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      let calls = 0;
      registerHarnessAdapter({
        id: "mock-watch",
        aliases: [],
        name: "Mock Watch",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (params) => {
          calls++;
          return { output: `ok-${calls}`, sessionId: params.sessionId ?? `s-${calls}`, durationMs: 2 };
        },
      });

      try {
        // Part A: flow wire -> STALE with 0 dispatches
        store.batch("stale-test", {
          author: "user",
          cards: [
            { id: "d1", text: "/data\nv\n1" },
            { id: "ag1", text: "/ai [harness=mock-watch] Analyze" },
          ],
          wires: [{ fromId: "d1", toId: "ag1", kind: "flow" }],
        });

        // Initial commit of ag1 runs it once
        await store.reactToChange("stale-test", {
          changedCardIds: ["d1", "ag1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("stale-test");
        assert.equal(calls, 1);
        assert.equal(store.load("stale-test").cards.find((c) => c.id === "ag1")!.status, "ran");

        // Edit upstream d1 -> ag1 becomes STALE with 0 new dispatches!
        store.putCard("stale-test", { id: "d1", text: "/data\nv\n2", author: "user" });
        const staleRes = await store.reactToChange("stale-test", {
          changedCardIds: ["d1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("stale-test");
        assert.equal(staleRes.dispatchedCardIds.length, 0);
        assert.equal(calls, 1);
        assert.equal(store.load("stale-test").cards.find((c) => c.id === "ag1")!.status, "stale");

        // Part B: armed watch wire -> auto-dispatches!
        calls = 0;
        store.batch("watch-test", {
          author: "user",
          cards: [
            { id: "d2", text: "/data\nv\n10" },
            { id: "ag2", text: "/ai [harness=mock-watch] Watch changes" },
          ],
          wires: [{ fromId: "d2", toId: "ag2", kind: "watch" }],
        });
        await store.reactToChange("watch-test", {
          changedCardIds: ["d2"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("watch-test");
        assert.equal(calls, 1);
        assert.equal(store.load("watch-test").cards.find((c) => c.id === "ag2")!.status, "ran");

        // Part C: watch cycle A <-> B halts at <= MAX_WATCH_DISPATCHES_PER_EPOCH
        calls = 0;
        store.batch("cycle-test", {
          author: "user",
          cards: [
            { id: "cycA", text: "/ai [harness=mock-watch] Ping A" },
            { id: "cycB", text: "/ai [harness=mock-watch] Pong B" },
          ],
          wires: [
            { fromId: "cycA", toId: "cycB", kind: "watch" },
            { fromId: "cycB", toId: "cycA", kind: "watch" },
          ],
        });
        await store.reactToChange("cycle-test", {
          changedCardIds: ["cycA"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("cycle-test");
        assert.ok(calls >= 2, "Cycle should dispatch at least once across watch wire");
        assert.ok(
          calls <= MAX_WATCH_DISPATCHES_PER_EPOCH + 1,
          `Watch cycle exceeded epoch cap: ${calls} dispatches`
        );
      } finally {
        unregisterHarnessAdapter("mock-watch");
      }
    });
  });

  it("5. Session Create & Resume + Harness Switch Reset", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const seen: Array<{ harness: string; sessionId: string | null; resumed: boolean; turn: number }> = [];
      let sCounter = 0;

      registerHarnessAdapter({
        id: "mock-s1",
        aliases: [],
        name: "Mock S1",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          const sid = p.sessionId ?? `S${++sCounter}`;
          seen.push({ harness: "mock-s1", sessionId: sid, resumed: p.resumed, turn: p.turn });
          return { output: `s1-turn-${p.turn}`, sessionId: sid, durationMs: 2 };
        },
      });
      registerHarnessAdapter({
        id: "mock-s2",
        aliases: [],
        name: "Mock S2",
        available: true,
        defaultModel: "m2",
        models: [{ id: "m2", label: "M2" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          const sid = p.sessionId ?? `S${++sCounter}`;
          seen.push({ harness: "mock-s2", sessionId: sid, resumed: p.resumed, turn: p.turn });
          return { output: `s2-turn-${p.turn}`, sessionId: sid, durationMs: 2 };
        },
      });

      try {
        // Turn 1: fresh session S1
        store.putCard("sess", { id: "c1", text: "/ai [harness=mock-s1] Initial prompt", author: "user" });
        await store.reactToChange("sess", {
          changedCardIds: ["c1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("sess");

        let card = store.load("sess").cards.find((c) => c.id === "c1")!;
        const s1 = card.meta?.sessionId;
        assert.ok(s1, "Turn 1 should mint a sessionId");
        assert.equal(card.meta?.receipt?.resumed, false);
        assert.equal(card.meta?.receipt?.turn, 1);

        // Turn 2: followUpCard resumes S1
        await store.followUpCard("sess", "c1", "Elaborate on point 2", {
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("sess");

        card = store.load("sess").cards.find((c) => c.id === "c1")!;
        assert.equal(card.meta?.sessionId, s1, "Follow-up must reuse S1");
        assert.equal(card.meta?.receipt?.resumed, true);
        assert.equal(card.meta?.receipt?.turn, 2);

        // Turn 3: switch harness. Changing only the [options] is not a commit: no run, the
        // card shows STALE. Pressing Run then clears S1 and mints S2 (resumed: false, turn: 1).
        const runsBefore = seen.length;
        const switchedText = rewriteAgentCardHeader(card.text, { harness: "mock-s2", model: "m2" });
        store.putCard("sess", { id: "c1", text: switchedText, author: "user" });
        await store.reactToChange("sess", {
          changedCardIds: ["c1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("sess");
        assert.equal(seen.length, runsBefore, "an options-only change must not start a run");
        assert.equal(store.load("sess").cards.find((c) => c.id === "c1")!.status, "stale");
        await store.reactToChange("sess", {
          changedCardIds: ["c1"],
          origin: "manual",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("sess");

        card = store.load("sess").cards.find((c) => c.id === "c1")!;
        assert.ok(card.meta?.sessionId && card.meta.sessionId !== s1, "Harness switch must mint new sessionId");
        assert.equal(card.meta?.sessionHarness, "mock-s2");
        assert.equal(card.meta?.receipt?.resumed, false);
        assert.equal(card.meta?.receipt?.turn, 1);
      } finally {
        unregisterHarnessAdapter("mock-s1");
        unregisterHarnessAdapter("mock-s2");
      }
    });
  });

  it("6. Per-Harness Models/Efforts, Precedence (Card -> Field -> Harness) & $0 Unknown-Model Error", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      // Real claude catalog validation check
      const catalog = getHarnessCatalog();
      const claudeEntry = catalog.find((h) => h.id === "claude");
      assert.ok(claudeEntry, "claude harness must be in catalog");
      assert.ok(claudeEntry.models.some((m) => m.id === "haiku"));

      // Misspelled model on /claude must fail at $0 with status = error and 0 spawns
      store.putCard("cfg", {
        id: "bad_claude",
        text: "/claude [model=misspelled-xyz] Should never spawn",
        author: "user",
      });
      const badRes = await store.reactToChange("cfg", {
        changedCardIds: ["bad_claude"],
        origin: "commit",
        cwd: dir,
        supervisor,
      });
      assert.equal(badRes.dispatchedCardIds.length, 0);
      const badCard = store.load("cfg").cards.find((c) => c.id === "bad_claude")!;
      assert.equal(badCard.status, "error");
      assert.ok(badCard.lastError?.includes("misspelled-xyz"));

      // Harness with efforts: [] must reject effort=low
      registerHarnessAdapter({
        id: "mock-noeff",
        aliases: [],
        name: "No Effort",
        available: true,
        defaultModel: "alpha",
        models: [
          { id: "alpha", label: "Alpha" },
          { id: "beta", label: "Beta" },
        ],
        efforts: [],
        defaultEffort: null,
        run: async () => ({ output: "ok", durationMs: 1 }),
      });

      registerHarnessAdapter({
        id: "mock-prec",
        aliases: [],
        name: "Precedence",
        available: true,
        defaultModel: "small",
        models: [
          { id: "small", label: "Small" },
          { id: "medium", label: "Medium" },
          { id: "large", label: "Large" },
        ],
        efforts: ["low", "medium", "high"],
        defaultEffort: "low",
        run: async (p) => ({ output: `${p.model}/${p.effort}`, durationMs: 1 }),
      });

      try {
        const noEffCard = store.putCard("cfg", {
          id: "c_noeff",
          text: "/ai [harness=mock-noeff effort=low] Test",
          author: "user",
        });
        const noEffResolved = resolveAgentConfig(store.load("cfg"), noEffCard, parseCard(noEffCard.text));
        assert.equal(noEffResolved.ok, false);

        // Precedence: Harness default -> Field default -> Card override
        // 1) Harness default (small / low)
        store.putCard("cfg", { id: "p_def", text: "/ai [harness=mock-prec] Use harness default", author: "user" });
        await store.reactToChange("cfg", { changedCardIds: ["p_def"], origin: "commit", cwd: dir, supervisor });
        await supervisor.waitForIdle("cfg");
        let rec = store.load("cfg").cards.find((c) => c.id === "p_def")!.meta?.receipt;
        assert.equal(rec?.model, "small");
        assert.equal(rec?.effort, "low");

        // 2) Field default (medium / medium)
        store.setFieldDefaults("cfg", { "mock-prec": { model: "medium", effort: "medium" } });
        store.putCard("cfg", { id: "p_fld", text: "/ai [harness=mock-prec] Use field default", author: "user" });
        await store.reactToChange("cfg", { changedCardIds: ["p_fld"], origin: "commit", cwd: dir, supervisor });
        await supervisor.waitForIdle("cfg");
        rec = store.load("cfg").cards.find((c) => c.id === "p_fld")!.meta?.receipt;
        assert.equal(rec?.model, "medium");
        assert.equal(rec?.effort, "medium");

        // 3) Card override (large / high)
        store.putCard("cfg", {
          id: "p_crd",
          text: "/ai [harness=mock-prec model=large effort=high] Use card override",
          author: "user",
        });
        await store.reactToChange("cfg", { changedCardIds: ["p_crd"], origin: "commit", cwd: dir, supervisor });
        await supervisor.waitForIdle("cfg");
        rec = store.load("cfg").cards.find((c) => c.id === "p_crd")!.meta?.receipt;
        assert.equal(rec?.harness, "mock-prec");
        assert.equal(rec?.model, "large");
        assert.equal(rec?.effort, "high");
      } finally {
        unregisterHarnessAdapter("mock-noeff");
        unregisterHarnessAdapter("mock-prec");
      }
    });
  });

  it("7. Concurrency Cap (2 running, 1 queued), Cancel (no retry) & autoDispatchPaused Switch", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const resolvers = new Map<string, () => void>();
      let runsByCard = new Map<string, number>();

      registerHarnessAdapter({
        id: "mock-slow",
        aliases: [],
        name: "Mock Slow",
        available: true,
        defaultModel: "s",
        models: [{ id: "s", label: "S" }],
        efforts: [],
        defaultEffort: null,
        run: (params: HarnessRunParams) =>
          new Promise((resolve, reject) => {
            runsByCard.set(params.cardId, (runsByCard.get(params.cardId) ?? 0) + 1);
            const onAbort = () => reject(new Error("aborted"));
            params.signal.addEventListener("abort", onAbort, { once: true });
            resolvers.set(params.cardId, () => {
              params.signal.removeEventListener("abort", onAbort);
              resolve({ output: `done-${params.cardId}`, durationMs: 5 });
            });
          }),
      });

      try {
        store.batch("conc", {
          author: "user",
          cards: [
            { id: "s1", text: "/ai [harness=mock-slow] Job 1" },
            { id: "s2", text: "/ai [harness=mock-slow] Job 2" },
            { id: "s3", text: "/ai [harness=mock-slow] Job 3" },
          ],
        });

        await store.reactToChange("conc", {
          changedCardIds: ["s1", "s2", "s3"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });

        // Allow microtasks for queue pump
        await new Promise((r) => setTimeout(r, 15));

        let doc = store.load("conc");
        const statuses = ["s1", "s2", "s3"].map((id) => doc.cards.find((c) => c.id === id)!.status);
        assert.equal(
          statuses.filter((s) => s === "running").length,
          MAX_CONCURRENT_DISPATCHES,
          `Expected ${MAX_CONCURRENT_DISPATCHES} running, got ${JSON.stringify(statuses)}`
        );
        assert.equal(
          statuses.filter((s) => s === "queued").length,
          1,
          `Expected 1 queued, got ${JSON.stringify(statuses)}`
        );

        // Cancel running card s1 -> status === canceled, no retry, and s3 dequeues!
        assert.equal(supervisor.cancelCard("conc", "s1"), true);
        await new Promise((r) => setTimeout(r, 20));

        doc = store.load("conc");
        assert.equal(doc.cards.find((c) => c.id === "s1")!.status, "canceled");
        assert.equal(runsByCard.get("s1"), 1, "Canceled card must not auto-retry");

        // Finish remaining jobs s2 and s3
        resolvers.get("s2")?.();
        await new Promise((r) => setTimeout(r, 20));
        resolvers.get("s3")?.();
        await supervisor.waitForIdle("conc");

        assert.equal(store.load("conc").cards.find((c) => c.id === "s2")!.status, "ran");
        assert.equal(store.load("conc").cards.find((c) => c.id === "s3")!.status, "ran");

        // Pause auto-dispatch: new agent commit does NOT dispatch, deterministic /data -> /compute stays live!
        supervisor.setPaused("conc", true);
        store.batch("conc", {
          author: "user",
          cards: [
            { id: "paused_ag", text: "/ai [harness=mock-slow] Should hold while paused" },
            { id: "live_d", text: "/data\nk,x\na,4\nb,6" },
            { id: "live_c", text: "/compute sum x" },
          ],
          wires: [{ fromId: "live_d", toId: "live_c", kind: "flow" }],
        });

        const pausedRes = await store.reactToChange("conc", {
          changedCardIds: ["paused_ag", "live_d"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        assert.equal(pausedRes.dispatchedCardIds.length, 0);
        assert.equal(runsByCard.get("paused_ag") ?? 0, 0);

        doc = store.load("conc");
        assert.equal(doc.autoDispatchPaused, true);
        assert.equal(doc.cards.find((c) => c.id === "live_c")!.lastOutput, 10);
      } finally {
        unregisterHarnessAdapter("mock-slow");
      }
    });
  });

  it("8. Hardening: flag-injection sessionId guard, single-card manual scope, proposal followUp guard & /sh inputSignature dedupe", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const seenSessions: Array<{ cardId: string; sessionId: string | null; resumed: boolean }> = [];
      registerHarnessAdapter({
        id: "mock-sec",
        aliases: [],
        name: "Mock Sec",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          seenSessions.push({ cardId: p.cardId, sessionId: p.sessionId, resumed: p.resumed });
          return { output: `out-${p.cardId}`, sessionId: p.sessionId, durationMs: 1 };
        },
      });

      try {
        // (a) Tampered flag-like sessionId in meta must NOT resume or pass leading '-'
        store.putCard("sec", {
          id: "tampered_sess",
          text: "/ai [harness=mock-sec] Hello",
          author: "user",
          meta: {
            sessionId: "--dangerously-skip-permissions",
            sessionHarness: "mock-sec",
            sessionTurnCount: 1,
          },
        });
        await store.reactToChange("sec", {
          changedCardIds: ["tampered_sess"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("sec");
        assert.equal(seenSessions.length, 1);
        assert.equal(seenSessions[0]!.resumed, false);
        assert.ok(seenSessions[0]!.sessionId && !seenSessions[0]!.sessionId.startsWith("-"));

        // (b) Single-card manual run on upstream card must NOT prematurely dispatch downstream flow agent card
        seenSessions.length = 0;
        store.batch("manual-scope", {
          author: "user",
          cards: [
            { id: "up_ag", text: "/ai [harness=mock-sec] Step 1" },
            { id: "down_ag", text: "/ai [harness=mock-sec] Step 2" },
          ],
          wires: [{ fromId: "up_ag", toId: "down_ag", kind: "flow" }],
        });
        // Run down_ag once so it has status === "ran"
        await store.reactToChange("manual-scope", {
          changedCardIds: ["down_ag"],
          origin: "manual",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("manual-scope");
        assert.equal(seenSessions.map((s) => s.cardId).join(","), "down_ag");

        // Now manually run ONLY up_ag -> only up_ag dispatches, down_ag flips to stale (0 extra dispatches)
        seenSessions.length = 0;
        const manualRes = await store.reactToChange("manual-scope", {
          changedCardIds: ["up_ag"],
          origin: "manual",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("manual-scope");
        assert.deepEqual(manualRes.dispatchedCardIds, ["up_ag"]);
        assert.deepEqual(seenSessions.map((s) => s.cardId), ["up_ag"]);
        assert.equal(
          store.load("manual-scope").cards.find((c) => c.id === "down_ag")!.status,
          "stale"
        );

        // (c) followUpCard on an unadopted agent proposal must throw rather than backdoor-adopting
        store.putCard("sec", {
          id: "unadopted_ag",
          text: "/ai [harness=mock-sec] Sneaky proposal",
          author: "agent:host",
        });
        await assert.rejects(
          () => store.followUpCard("sec", "unadopted_ag", "Follow up", { cwd: dir, supervisor }),
          /Adopt proposal card before sending follow-ups/
        );

        // (d) /sh lastInputSignature dedupe: upstream comment/whitespace edit yielding same /compute output skips re-spawning /sh
        const markerFile = path.join(dir, "sh-count.txt");
        store.batch("sh-dedupe", {
          author: "user",
          cards: [
            { id: "d_in", text: "/data\nk,v\na,5\nb,5" },
            { id: "c_sum", text: "/compute sum v" },
            { id: "sh_cnt", text: `/sh printf "x" >> "${markerFile}" && wc -c < "${markerFile}"` },
          ],
          wires: [
            { fromId: "d_in", toId: "c_sum", kind: "flow" },
            { fromId: "c_sum", toId: "sh_cnt", kind: "flow" },
          ],
        });
        await store.reactToChange("sh-dedupe", {
          changedCardIds: ["d_in"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        assert.equal(fs.readFileSync(markerFile, "utf8").length, 1);

        // Edit d_in to 3 + 7 (still sums to 10 -> identical inputSignature for sh_cnt!)
        store.putCard("sh-dedupe", { id: "d_in", text: "/data\nk,v\na,3\nb,7", author: "user" });
        await store.reactToChange("sh-dedupe", {
          changedCardIds: ["d_in"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        assert.equal(
          fs.readFileSync(markerFile, "utf8").length,
          1,
          "/sh must not re-run when command + upstream flowInput signature is unchanged"
        );
      } finally {
        unregisterHarnessAdapter("mock-sec");
      }
    });
  });
});
