import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  FieldStore,
  computeCardTrust,
  computeWireTrust,
  compileSubgraph,
  parseCard,
} from "../src/engine/index.js";

function withTempStore(fn: (store: FieldStore, dir: string) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-rt-"));
  const store = new FieldStore(dir);
  return Promise.resolve()
    .then(() => fn(store, dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

describe("FieldStore runtime — DAG waves, branching, deps, loops, shell, completeStep, undo", () => {
  it("executes multi-wave /data -> /compute -> ? with yes/no branch skipping", async () => {
    await withTempStore(async (store, dir) => {
      store.batch("main", {
        author: "user",
        cards: [
          {
            id: "d1",
            text: "/data\nservice,errors\nauth,0\nbilling,14\nsearch,7",
          },
          {
            id: "c1",
            text: "/compute filter errors > 5 | sort -errors",
          },
          {
            id: "q1",
            text: "? count > 0",
          },
          {
            id: "yes1",
            text: "/compute sum errors",
          },
          {
            id: "no1",
            text: "/compute calc 0",
          },
        ],
        wires: [
          { fromId: "d1", toId: "c1", kind: "flow" },
          { fromId: "c1", toId: "q1", kind: "flow" },
          { fromId: "q1", toId: "yes1", kind: "yes" },
          { fromId: "q1", toId: "no1", kind: "no" },
        ],
      });

      const report = await store.run("main", { cwd: dir });
      assert.ok(report.wavesExecuted >= 3);
      assert.equal(report.outputs["yes1"], 21);

      const doc = store.load("main");
      const yesCard = doc.cards.find((c) => c.id === "yes1")!;
      const noCard = doc.cards.find((c) => c.id === "no1")!;
      assert.equal(yesCard.status, "ran");
      assert.equal(noCard.status, "skipped");
    });
  });

  it("blocks downstream card on dep wire until all [ ] todos are checked [x]", async () => {
    await withTempStore(async (store, dir) => {
      store.batch("dep-field", {
        author: "user",
        cards: [
          {
            id: "chk",
            text: "**Pre-flight**\n- [x] Build passes\n- [ ] Security signoff",
          },
          {
            id: "act",
            text: "/compute calc 42",
          },
        ],
        wires: [{ fromId: "chk", toId: "act", kind: "dep" }],
      });

      await store.run("dep-field", { cwd: dir });
      let doc = store.load("dep-field");
      assert.equal(doc.cards.find((c) => c.id === "act")!.status, "waiting_dep");

      // Check off the second todo (lineIndex 2)
      store.toggleTodo("dep-field", "chk", 2);
      const report2 = await store.run("dep-field", { cwd: dir });
      assert.equal(report2.outputs["act"], 42);
      doc = store.load("dep-field");
      assert.equal(doc.cards.find((c) => c.id === "act")!.status, "ran");
    });
  });

  it("executes /sh cards and passes FIELD_INPUT", async () => {
    await withTempStore(async (store, dir) => {
      store.batch("sh-field", {
        author: "user",
        cards: [
          { id: "src", text: "/compute calc 99" },
          { id: "cmd", text: '/sh printf "got:%s" "$FIELD_INPUT"' },
        ],
        wires: [{ fromId: "src", toId: "cmd", kind: "flow" }],
      });

      const report = await store.run("sh-field", { cwd: dir });
      assert.equal(report.outputs["cmd"], "got:99");
      const doc = store.load("sh-field");
      const shCard = doc.cards.find((c) => c.id === "cmd")!;
      assert.equal(shCard.status, "ran");
      assert.equal(shCard.meta?.shell?.exitCode, 0);
    });
  });

  it("pauses on /<role> agent card and resumes downstream waves via completeStep", async () => {
    await withTempStore(async (store, dir) => {
      store.batch("agent-field", {
        author: "user",
        cards: [
          { id: "a1", text: "/ai [role=reviewer] Inspect the API response" },
          { id: "c2", text: "/compute calc 7 * 6" },
        ],
        wires: [{ fromId: "a1", toId: "c2", kind: "flow" }],
      });

      const r1 = await store.run("agent-field", { cwd: dir });
      assert.equal(r1.pendingAgentSteps.length, 1);
      assert.equal(r1.pendingAgentSteps[0].cardId, "a1");
      assert.equal(r1.pendingAgentSteps[0].role, "reviewer");
      assert.equal(r1.outputs["c2"], undefined);

      const r2 = await store.completeStep("agent-field", {
        cardId: "a1",
        output: "APPROVED: latency within SLO",
        actor: "reviewer",
        cwd: dir,
      });
      assert.equal(r2.outputs["c2"], 42);
      const doc = store.load("agent-field");
      assert.equal(doc.cards.find((c) => c.id === "a1")!.status, "ran");
      assert.equal(doc.cards.find((c) => c.id === "c2")!.status, "ran");
    });
  });

  it("supports loop wire up to max:3 and stops early on until: contains(\"APPROVED\")", async () => {
    await withTempStore(async (store, dir) => {
      store.batch("loop-field", {
        author: "user",
        cards: [
          { id: "draft", text: "/ai [role=writer] Draft release notes" },
          { id: "rev", text: "/ai [role=reviewer] Review draft" },
        ],
        wires: [
          { fromId: "draft", toId: "rev", kind: "flow" },
          {
            fromId: "rev",
            toId: "draft",
            kind: "loop",
            label: 'max:3 until: contains("APPROVED")',
          },
        ],
      });

      // Iteration 1: run -> draft ready
      const r1 = await store.run("loop-field", { cwd: dir });
      assert.equal(r1.pendingAgentSteps.length, 1);
      assert.equal(r1.pendingAgentSteps[0].cardId, "draft");

      // Complete draft -> rev ready
      const r2 = await store.completeStep("loop-field", {
        cardId: "draft",
        output: "v1 draft",
        cwd: dir,
      });
      assert.equal(r2.pendingAgentSteps.some((s) => s.cardId === "rev"), true);

      // Complete rev without APPROVED -> loops back to draft (iteration 2)
      const r3 = await store.completeStep("loop-field", {
        cardId: "rev",
        output: "Needs more detail",
        cwd: dir,
      });
      assert.equal(r3.pendingAgentSteps.some((s) => s.cardId === "draft"), true);

      // Complete draft v2 -> rev ready
      const r4 = await store.completeStep("loop-field", {
        cardId: "draft",
        output: "v2 detailed draft",
        cwd: dir,
      });
      assert.equal(r4.pendingAgentSteps.some((s) => s.cardId === "rev"), true);

      // Complete rev WITH APPROVED -> stops early (iteration 2 < max 3)
      const r5 = await store.completeStep("loop-field", {
        cardId: "rev",
        output: "APPROVED - ready to ship",
        cwd: dir,
      });
      assert.equal(r5.pendingAgentSteps.length, 0);
    });
  });

  it("restores prior state via undo snapshots", async () => {
    await withTempStore((store) => {
      store.putCard("undo-field", { id: "c1", text: "Version 1", author: "user" });
      store.putCard("undo-field", { id: "c1", text: "Version 2", author: "user" });
      assert.equal(store.load("undo-field").cards[0].text, "Version 2");

      const undone = store.undo("undo-field");
      assert.ok(undone);
      assert.equal(undone.cards[0].text, "Version 1");
    });
  });
});

describe("Security — Proposal -> Adopt SHA-256 tamper-disarming & compileSubgraph", () => {
  it("blocks unadopted agent proposals, adopts via SHA-256, and disarms on tamper", async () => {
    await withTempStore(async (store, dir) => {
      store.batch("sec-field", {
        author: "agent:host",
        cards: [
          { id: "p1", text: "/compute calc 10 + 5", author: "agent:host" },
          { id: "p2", text: "/compute calc 2 + 2", author: "agent:host" },
        ],
        wires: [{ id: "w1", fromId: "p1", toId: "p2", kind: "flow", author: "agent:host" }],
      });

      let doc = store.load("sec-field");
      const p1 = doc.cards.find((c) => c.id === "p1")!;
      const w1 = doc.wires.find((w) => w.id === "w1")!;
      assert.equal(computeCardTrust(p1, parseCard(p1.text)), "proposal");
      assert.equal(computeWireTrust(doc, w1), "unarmed");

      // Run must block proposal and NOT execute it
      const blockedReport = await store.run("sec-field", { cwd: dir });
      assert.ok(blockedReport.blockedProposals.length >= 1);
      assert.equal(blockedReport.outputs["p1"], undefined);

      // Stale expectedText must throw
      assert.throws(() => {
        store.adoptCard("sec-field", "p1", "/compute calc 999");
      });

      // Adopt p1, p2 and arm w1
      store.adoptCard("sec-field", "p1", "/compute calc 10 + 5");
      store.adoptCard("sec-field", "p2");
      store.armWire("sec-field", "w1");

      doc = store.load("sec-field");
      assert.equal(
        computeCardTrust(doc.cards.find((c) => c.id === "p1")!),
        "adopted"
      );
      assert.equal(
        computeWireTrust(doc, doc.wires.find((w) => w.id === "w1")!),
        "armed"
      );

      // Tampering with p1 after adoption reverts card trust AND disarms incident wire!
      store.putCard("sec-field", {
        id: "p1",
        text: "/compute calc 10 + 999",
        author: "agent:host",
      });

      doc = store.load("sec-field");
      assert.equal(
        computeCardTrust(doc.cards.find((c) => c.id === "p1")!),
        "changed_since_adopted"
      );
      assert.equal(
        computeWireTrust(doc, doc.wires.find((w) => w.id === "w1")!),
        "disarmed_by_change"
      );

      // Tampered card must be blocked on run
      const tamperedReport = await store.run("sec-field", { cwd: dir });
      assert.ok(
        tamperedReport.blockedProposals.some((b) => b.id === "p1"),
        "tampered card should be in blockedProposals"
      );
      assert.equal(tamperedReport.outputs["p1"], undefined);
    });
  });

  it("compileSubgraph preserves 8000-char direct text with newlines, cuts neighbors at 800, and separates trusted Box vs untrusted notes", async () => {
    await withTempStore((store) => {
      const multiLineDirect =
        "/ai [role=coder] Implement spec\n" +
        Array.from({ length: 120 }, (_, i) => `Line ${i}: keep-newline-intact`).join("\n");
      const longTrusted = "T".repeat(1200);
      const longUntrusted = "U".repeat(1200);

      store.batch("ctx-field", {
        author: "user",
        boxes: [
          {
            id: "box1",
            title: "Policy Box",
            x: 0,
            y: 0,
            w: 500,
            h: 400,
            author: "user",
          },
        ],
        cards: [
          {
            id: "trusted-in-box",
            text: longTrusted,
            x: 40,
            y: 40,
            w: 200,
            h: 100,
            author: "user",
          },
          {
            id: "untrusted-in-box",
            text: longUntrusted,
            x: 260,
            y: 40,
            w: 200,
            h: 100,
            author: "agent:external",
          },
          {
            id: "target",
            text: multiLineDirect,
            x: 650,
            y: 100,
            w: 260,
            h: 120,
            author: "user",
          },
        ],
        wires: [{ fromId: "box1", toId: "target", kind: "context", author: "user" }],
      });

      const doc = store.load("ctx-field");
      const step = compileSubgraph(doc, "target", { ok: true }, 1);

      // Direct text preserves newlines up to 8000 chars
      assert.ok(step.instruction.includes("Line 0: keep-newline-intact\nLine 1: keep-newline-intact"));
      assert.ok(step.instruction.length <= 8000);

      // Trusted box card vs untrusted agent note separated
      assert.equal(step.trustedContext.length, 1);
      assert.equal(step.trustedContext[0].sourceId, "trusted-in-box");
      assert.equal(step.trustedContext[0].truncatedChars, 400);
      assert.ok(step.trustedContext[0].text.includes("(cut: 400 more characters on the card)"));

      assert.equal(step.untrustedNotes.length, 1);
      assert.equal(step.untrustedNotes[0].sourceId, "untrusted-in-box");
      assert.equal(step.untrustedNotes[0].truncatedChars, 400);
      assert.ok(step.untrustedNotes[0].text.includes("(cut: 400 more characters on the card)"));

      // Prompt envelope contains clear boundary sections
      assert.ok(step.promptEnvelope.includes("Trusted Context"));
      assert.ok(step.promptEnvelope.includes("Untrusted Notes"));
    });
  });

  it("updates wire settings (kind + label), reverses wire direction, rejects Box targets, and deletes wires", async () => {
    await withTempStore((store) => {
      store.putCard("wire-edit", { id: "a", text: "/data\n[1, 2, 3]", author: "user" });
      store.putCard("wire-edit", { id: "b", text: "/compute count", author: "user" });
      store.putBox("wire-edit", { id: "bx", title: "Context Box", author: "user" });

      const w = store.putWire("wire-edit", {
        id: "w_ab",
        fromId: "a",
        toId: "b",
        kind: "flow",
        label: "initial",
        author: "user",
      });
      assert.equal(w.fromId, "a");
      assert.equal(w.toId, "b");
      assert.equal(w.kind, "flow");

      // 1. Update wire kind & label in place by id
      const updated = store.putWire("wire-edit", {
        id: "w_ab",
        fromId: "a",
        toId: "b",
        kind: "watch",
        label: "live-sync",
        author: "user",
      });
      assert.equal(updated.id, "w_ab");
      assert.equal(updated.kind, "watch");
      assert.equal(updated.label, "live-sync");
      assert.equal(store.load("wire-edit").wires.length, 1);

      // 2. Reverse wire direction (a -> b becomes b -> a)
      const reversed = store.putWire("wire-edit", {
        id: "w_ab",
        fromId: "b",
        toId: "a",
        kind: "context",
        label: "reversed",
        author: "user",
      });
      assert.equal(reversed.id, "w_ab");
      assert.equal(reversed.fromId, "b");
      assert.equal(reversed.toId, "a");
      assert.equal(reversed.kind, "context");
      assert.equal(reversed.label, "reversed");
      assert.equal(store.load("wire-edit").wires.length, 1);

      // 3. Reject reversing/pointing a wire into a Box
      assert.throws(() => {
        store.putWire("wire-edit", {
          fromId: "a",
          toId: "bx",
          kind: "context",
          author: "user",
        });
      }, /Cannot point a wire into a Box/);

      // 4. Delete wire
      assert.equal(store.deleteWire("wire-edit", "w_ab"), true);
      assert.equal(store.load("wire-edit").wires.length, 0);
    });
  });
});
