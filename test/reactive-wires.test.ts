import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  DispatchSupervisor,
  FieldStore,
  computeWireTrust,
  registerHarnessAdapter,
  unregisterHarnessAdapter,
} from "../src/engine/index.js";
import {
  parsePublished,
  publishedToDocument,
  toPublished,
} from "../src/engine/published.js";

function withTempStore(
  fn: (store: FieldStore, supervisor: DispatchSupervisor, dir: string) => void | Promise<void>,
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-live-wires-"));
  const store = new FieldStore(dir);
  const supervisor = new DispatchSupervisor(store, { defaultCwd: dir });
  return Promise.resolve()
    .then(() => fn(store, supervisor, dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

describe("Reactive (⚡ Live) vs. Static Reference Wires", () => {
  it("1. Wire.live persistence in putWire, label/kind updates, and published round-trip", async () => {
    await withTempStore(async (store) => {
      store.putCard("persist", { id: "a", text: "Source note", author: "user" });
      store.putCard("persist", { id: "b", text: "Target note", author: "user" });

      // Default wire omits live / falsy
      const w0 = store.putWire("persist", {
        id: "w_ab",
        fromId: "a",
        toId: "b",
        kind: "context",
        label: "ref",
        author: "user",
      });
      assert.equal(Boolean(w0.live), false);

      // Enable live: true
      const w1 = store.putWire("persist", {
        id: "w_ab",
        fromId: "a",
        toId: "b",
        kind: "context",
        label: "ref",
        live: true,
        author: "user",
      });
      assert.equal(w1.live, true);

      // Updating label/kind with live === undefined MUST preserve existing.live === true
      const w2 = store.putWire("persist", {
        id: "w_ab",
        fromId: "a",
        toId: "b",
        kind: "flow",
        label: "updated label",
        author: "user",
      });
      assert.equal(w2.live, true, "existing.live must be preserved when input.live is omitted");
      assert.equal(w2.kind, "flow");
      assert.equal(w2.label, "updated label");

      // Reload from disk confirms persistence
      const loaded = store.load("persist");
      assert.equal(loaded.wires.find((w) => w.id === "w_ab")?.live, true);

      // Published round-trip preserves live: true while keeping imported wire disarmed until adopted
      const { field } = toPublished(loaded);
      const parsedPub = parsePublished(JSON.stringify(field));
      assert.equal(parsedPub.wires.find((w) => w.id === "w_ab")?.live, true);
      const importedDoc = publishedToDocument(parsedPub);
      const impWire = importedDoc.wires.find((w) => w.id === "w_ab")!;
      assert.equal(impWire.live, true);
      assert.equal(
        computeWireTrust(importedDoc, impWire),
        "unarmed",
        "Imported live wire must arrive unarmed until the owner adopts it",
      );

      // Disable live: false
      const w3 = store.putWire("persist", {
        id: "w_ab",
        fromId: "a",
        toId: "b",
        kind: "flow",
        live: false,
        author: "user",
      });
      assert.equal(w3.live, false);
      assert.equal(store.load("persist").wires.find((w) => w.id === "w_ab")?.live, false);
    });
  });

  it("2. Static wire (live: false / default) marks downstream AI stale at $0 without auto-running", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      let calls = 0;
      registerHarnessAdapter({
        id: "mock-live-static",
        aliases: [],
        name: "Mock Static",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          calls++;
          return { output: `run-${calls}`, sessionId: p.sessionId ?? `s-${calls}`, durationMs: 1 };
        },
      });
      try {
        store.batch("static-f", {
          author: "user",
          cards: [
            { id: "src", text: "Draft v1" },
            { id: "ai", text: "/ai [harness=mock-live-static] Critique draft" },
          ],
          wires: [{ id: "w1", fromId: "src", toId: "ai", kind: "context", live: false }],
        });

        // Initial manual run of AI
        await store.reactToChange("static-f", {
          changedCardIds: ["ai"],
          origin: "manual",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("static-f");
        assert.equal(calls, 1);
        assert.equal(store.load("static-f").cards.find((c) => c.id === "ai")?.status, "ran");

        // Upstream edit across static wire -> marks stale, 0 new dispatches
        store.putCard("static-f", { id: "src", text: "Draft v2", author: "user" });
        const res = await store.reactToChange("static-f", {
          changedCardIds: ["src"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("static-f");
        assert.equal(res.dispatchedCardIds.length, 0);
        assert.equal(calls, 1);
        assert.equal(store.load("static-f").cards.find((c) => c.id === "ai")?.status, "stale");
      } finally {
        unregisterHarnessAdapter("mock-live-static");
      }
    });
  });

  it("3. Live wire (live: true + armed) auto-triggers downstream AI card on upstream edit (card and Box sources), and respects trust gates", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const runs: string[] = [];
      registerHarnessAdapter({
        id: "mock-live-run",
        aliases: [],
        name: "Mock Live",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          runs.push(p.cardId);
          return { output: `ok-${runs.length}`, sessionId: p.sessionId ?? `s-${runs.length}`, durationMs: 1 };
        },
      });
      try {
        store.batch("live-f", {
          author: "user",
          boxes: [{ id: "bx1", title: "Inputs", x: 0, y: 0, w: 360, h: 240 }],
          cards: [
            { id: "note1", text: "Initial spec", x: 30, y: 50, boxId: "bx1" },
            { id: "ai_direct", text: "/ai [harness=mock-live-run] Summarize direct", x: 480, y: 40 },
            { id: "ai_box", text: "/ai [harness=mock-live-run] Summarize box", x: 480, y: 260 },
          ],
          wires: [
            { id: "w_direct", fromId: "note1", toId: "ai_direct", kind: "context", live: true },
            { id: "w_box", fromId: "bx1", toId: "ai_box", kind: "context", live: true },
          ],
        });

        // Upstream edit on note1 inside bx1 triggers BOTH ai_direct and ai_box (parallel 1-hop fan-out)
        store.putCard("live-f", { id: "note1", text: "Updated spec v2", x: 30, y: 50, boxId: "bx1", author: "user" });
        const res = await store.reactToChange("live-f", {
          changedCardIds: ["note1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-f");

        assert.deepEqual([...res.dispatchedCardIds].sort(), ["ai_box", "ai_direct"]);
        assert.deepEqual([...runs].sort(), ["ai_box", "ai_direct"]);
        const doc = store.load("live-f");
        assert.equal(doc.cards.find((c) => c.id === "ai_direct")?.status, "ran");
        assert.equal(doc.cards.find((c) => c.id === "ai_box")?.status, "ran");

        // Security gate: an unarmed agent-proposed live context wire MUST NOT auto-trigger target AI
        runs.length = 0;
        store.putCard("live-f", { id: "untrusted_src", text: "External note", x: 30, y: 500, author: "user" });
        store.putCard("live-f", { id: "ai_guarded", text: "/ai [harness=mock-live-run] Guarded", x: 480, y: 500, author: "user" });
        const agentWire = store.putWire("live-f", {
          id: "w_agent_live",
          fromId: "untrusted_src",
          toId: "ai_guarded",
          kind: "context",
          live: true,
          author: "agent:claude",
        });
        assert.equal(computeWireTrust(store.load("live-f"), agentWire), "unarmed");

        store.putCard("live-f", { id: "untrusted_src", text: "External note edited", x: 30, y: 500, author: "user" });
        await store.reactToChange("live-f", {
          changedCardIds: ["untrusted_src"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-f");
        assert.deepEqual(runs, [], "Unarmed agent-authored live wire must never auto-trigger");

        // Arming the wire allows the adopted upstream change to auto-trigger
        store.armWire("live-f", "w_agent_live");
        assert.equal(
          computeWireTrust(store.load("live-f"), store.load("live-f").wires.find((w) => w.id === "w_agent_live")!),
          "armed",
        );
        await store.reactToChange("live-f", {
          changedCardIds: ["untrusted_src"],
          origin: "adopt",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-f");
        assert.deepEqual(runs, ["ai_guarded"]);

        // Editing endpoint text disarms an agent-authored wire (disarmed_by_change) until re-armed or user-owned
        runs.length = 0;
        store.putCard("live-f", { id: "untrusted_src", text: "External note v3", x: 30, y: 500, author: "user" });
        assert.equal(
          computeWireTrust(store.load("live-f"), store.load("live-f").wires.find((w) => w.id === "w_agent_live")!),
          "disarmed_by_change",
        );
        await store.reactToChange("live-f", {
          changedCardIds: ["untrusted_src"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-f");
        assert.deepEqual(runs, [], "Disarmed-by-change wire must not auto-trigger");

        // User toggling live: true in Wire Pill promotes wire ownership to user (permanently armed across edits)
        store.putWire("live-f", {
          id: "w_agent_live",
          fromId: "untrusted_src",
          toId: "ai_guarded",
          kind: "context",
          live: true,
          author: "user",
        });
        store.putCard("live-f", { id: "untrusted_src", text: "External note v4", x: 30, y: 500, author: "user" });
        await store.reactToChange("live-f", {
          changedCardIds: ["untrusted_src"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-f");
        assert.deepEqual(runs, ["ai_guarded"]);

        // Browser / no-supervisor fallback marks target ready cleanly without crashing
        const noSupRes = await store.reactToChange("live-f", {
          changedCardIds: ["untrusted_src"],
          origin: "commit",
          cwd: dir,
        });
        assert.equal(noSupRes.dispatchedCardIds.length, 0);
        assert.equal(store.load("live-f").cards.find((c) => c.id === "ai_guarded")?.status, "ready");
      } finally {
        unregisterHarnessAdapter("mock-live-run");
      }
    });
  });

  it("4. Cycle & depth protection: A <-> B bidirectional live wires cap at 1 hop per reaction and never infinite-loop", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const fired: string[] = [];
      registerHarnessAdapter({
        id: "mock-live-cycle",
        aliases: [],
        name: "Mock Cycle",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          fired.push(p.cardId);
          return { output: `reply-${fired.length}`, sessionId: p.sessionId ?? `sc-${fired.length}`, durationMs: 1 };
        },
      });
      try {
        store.batch("live-cycle", {
          author: "user",
          cards: [
            { id: "A", text: "/ai [harness=mock-live-cycle] Agent A" },
            { id: "B", text: "/ai [harness=mock-live-cycle] Agent B" },
          ],
          wires: [
            { id: "w_ab", fromId: "A", toId: "B", kind: "flow", live: true },
            { id: "w_ba", fromId: "B", toId: "A", kind: "flow", live: true },
          ],
        });

        // Commit on A runs A once, then 1 live hop runs B once, then B -> A stops cleanly!
        await store.reactToChange("live-cycle", {
          changedCardIds: ["A"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-cycle");
        assert.deepEqual(fired, ["A", "B"], "A <-> B live loop must execute A once + 1 hop to B and stop");

        // Also test upstream Note -> A <-> B: editing Note triggers 1 hop (A) and caps before chaining A -> B -> A
        fired.length = 0;
        store.putCard("live-cycle", { id: "seed", text: "Upstream note", author: "user" });
        store.putWire("live-cycle", { id: "w_sa", fromId: "seed", toId: "A", kind: "context", live: true, author: "user" });
        store.putCard("live-cycle", { id: "seed", text: "Upstream note v2", author: "user" });
        await store.reactToChange("live-cycle", {
          changedCardIds: ["seed"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-cycle");
        assert.deepEqual(fired, ["A"], "Upstream Note -> A <-> B caps cleanly at 1 live hop");
      } finally {
        unregisterHarnessAdapter("mock-live-cycle");
      }
    });
  });

  it("5. Live vs. Static context wires into /sh and /chat Tinks", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const marker = path.join(dir, "live-sh.txt");
      let chatCalls = 0;
      registerHarnessAdapter({
        id: "mock-live-chat",
        aliases: [],
        name: "Mock Chat",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          chatCalls++;
          return { output: `chat-${chatCalls}`, sessionId: p.sessionId ?? `cs-${chatCalls}`, durationMs: 1 };
        },
      });
      try {
        store.batch("live-sh-chat", {
          author: "user",
          cards: [
            { id: "cfg", text: "PORT=8080" },
            { id: "sh1", text: `/sh printf "x" >> "${marker}"` },
            { id: "chat1", text: "/chat [harness=mock-live-chat] Track config updates" },
          ],
          wires: [
            { id: "w_sh", fromId: "cfg", toId: "sh1", kind: "context", live: false },
            { id: "w_chat", fromId: "cfg", toId: "chat1", kind: "context", live: false },
          ],
        });

        // Static context wires (live: false) do NOT auto-run /sh or /chat on upstream edit
        store.putCard("live-sh-chat", { id: "cfg", text: "PORT=8081", author: "user" });
        await store.reactToChange("live-sh-chat", {
          changedCardIds: ["cfg"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-sh-chat");
        assert.equal(fs.existsSync(marker), false, "Static context wire must not auto-run /sh");
        assert.equal(chatCalls, 0, "Static context wire must not auto-run /chat");

        // Enable live: true on both wires -> upstream edit auto-runs /sh and /chat!
        store.putWire("live-sh-chat", { id: "w_sh", fromId: "cfg", toId: "sh1", kind: "context", live: true, author: "user" });
        store.putWire("live-sh-chat", { id: "w_chat", fromId: "cfg", toId: "chat1", kind: "context", live: true, author: "user" });
        store.putCard("live-sh-chat", { id: "cfg", text: "PORT=9090", author: "user" });
        await store.reactToChange("live-sh-chat", {
          changedCardIds: ["cfg"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("live-sh-chat");
        assert.equal(fs.readFileSync(marker, "utf8"), "x", "Live context wire must auto-run /sh");
        assert.equal(chatCalls, 1, "Live context wire must auto-run /chat");
      } finally {
        unregisterHarnessAdapter("mock-live-chat");
      }
    });
  });
});
