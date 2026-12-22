import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  DispatchSupervisor,
  FieldStore,
  compileSubgraph,
  computeCardTrust,
  estimateVisualCardSize,
  parseCard,
  registerHarnessAdapter,
  rewriteAgentCardHeader,
  unregisterHarnessAdapter,
} from "../src/engine/index.js";
import { renderChatMarkdown } from "../src/ui/render.js";

function withTempStore(
  fn: (store: FieldStore, supervisor: DispatchSupervisor, dir: string) => void | Promise<void>
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-chat-"));
  const store = new FieldStore(dir);
  const supervisor = new DispatchSupervisor(store, { defaultCwd: dir });
  return Promise.resolve()
    .then(() => fn(store, supervisor, dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

describe("Wave 7 — Live Editorial /chat Card Primitive", () => {
  it("1. /chat parsing & rewriteAgentCardHeader preserves /chat token when switching harness", () => {
    const parsed = parseCard("/chat [harness=claude model=haiku effort=low] Product Brainstorm");
    assert.equal(parsed.kind, "chat");
    assert.equal(parsed.title, "Product Brainstorm");
    assert.equal(parsed.targetHarness, "claude");
    assert.equal(parsed.agentSpec?.harness, "claude");
    assert.equal(parsed.agentSpec?.model, "haiku");
    assert.equal(parsed.agentSpec?.effort, "low");
    assert.equal(parsed.isActionable, true);

    const rewritten = rewriteAgentCardHeader(
      "/chat [harness=claude model=haiku effort=low] Product Brainstorm",
      { harness: "agy", model: "gemini-4-neon" }
    );
    assert.ok(rewritten.startsWith("/chat ["), `Expected /chat token preserved, got: ${rewritten}`);
    const reparsed = parseCard(rewritten);
    assert.equal(reparsed.kind, "chat");
    assert.equal(reparsed.targetHarness, "agy");
    assert.equal(reparsed.agentSpec?.harness, "agy");
    assert.equal(reparsed.agentSpec?.model, "gemini-4-neon");
    assert.equal(reparsed.title, "Product Brainstorm");

    const plainChat = parseCard("/chat");
    assert.equal(plainChat.kind, "chat");
    assert.equal(plainChat.targetHarness, null);
  });

  it("2. Fresh session on drop with 0 spend; agent proposal blocked; bogus model fails at $0", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      let spawns = 0;
      registerHarnessAdapter({
        id: "mock-chat-drop",
        aliases: [],
        name: "Mock Chat Drop",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async () => {
          spawns++;
          return { output: "unexpected", durationMs: 1 };
        },
      });

      try {
        // User-authored /chat drop mints UUID sessionId, empty chatMessages, status idle, 0 spawns
        const dropped = store.putCard("drop", {
          id: "chat_u",
          text: "/chat [harness=mock-chat-drop model=m1 effort=low] Strategy",
          author: "user",
        });
        await store.reactToChange("drop", {
          changedCardIds: [dropped.id],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("drop");

        let doc = store.load("drop");
        const chatU = doc.cards.find((c) => c.id === "chat_u")!;
        assert.ok(chatU.meta?.sessionId && chatU.meta.sessionId.length >= 8, "Expected minted sessionId");
        assert.deepEqual(chatU.meta?.chatMessages ?? [], []);
        assert.equal(chatU.status, "idle");
        assert.equal(spawns, 0);

        // Agent-authored /chat stays blocked_trust
        store.putCard("drop", {
          id: "chat_a",
          text: "/chat [harness=mock-chat-drop model=m1] Agent Proposed Chat",
          author: "agent:host",
        });
        await store.reactToChange("drop", {
          changedCardIds: ["chat_a"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        doc = store.load("drop");
        assert.equal(doc.cards.find((c) => c.id === "chat_a")!.status, "blocked_trust");
        assert.equal(spawns, 0);

        // Invalid [model=bogus] sets status = "error" at $0
        store.putCard("drop", {
          id: "chat_bad",
          text: "/chat [harness=claude model=bogus] Bad Model Chat",
          author: "user",
        });
        await store.reactToChange("drop", {
          changedCardIds: ["chat_bad"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        doc = store.load("drop");
        const chatBad = doc.cards.find((c) => c.id === "chat_bad")!;
        assert.equal(chatBad.status, "error");
        assert.ok(chatBad.lastError?.includes("bogus"));
        assert.equal(spawns, 0);
      } finally {
        unregisterHarnessAdapter("mock-chat-drop");
      }
    });
  });

  it("3. Multi-turn chat session: Turn 1 (--session-id, resumed=false) -> Turn 2 (--resume, same sessionId, 4 messages)", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const calls: Array<{ sessionId: string | null; resumed: boolean; turn: number; prompt: string }> = [];

      registerHarnessAdapter({
        id: "mock-chat-mt",
        aliases: [],
        name: "Mock Chat MT",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          calls.push({ sessionId: p.sessionId, resumed: p.resumed, turn: p.turn, prompt: p.prompt });
          return {
            output: `Reply #${p.turn}: ack`,
            sessionId: p.sessionId,
            durationMs: 3,
          };
        },
      });

      try {
        const created = store.putCard("mt", {
          id: "chat1",
          text: "/chat [harness=mock-chat-mt model=m1 effort=low] Multi-Turn",
          author: "user",
        });
        const initialSid = created.meta?.sessionId;
        assert.ok(initialSid);

        // Turn 1
        await store.sendChatMessage("mt", "chat1", "Hello turn 1", { cwd: dir, supervisor });
        await supervisor.waitForIdle("mt");

        let card = store.load("mt").cards.find((c) => c.id === "chat1")!;
        assert.equal(calls.length, 1);
        assert.equal(calls[0].resumed, false);
        assert.equal(calls[0].sessionId, initialSid);
        assert.equal(card.status, "ran");
        assert.equal(card.lastOutput, "Reply #1: ack");
        assert.equal(card.meta?.chatMessages?.length, 2);
        assert.equal(card.meta?.chatMessages?.[0].role, "user");
        assert.equal(card.meta?.chatMessages?.[1].role, "assistant");

        // Turn 2
        await store.sendChatMessage("mt", "chat1", "Follow-up turn 2", { cwd: dir, supervisor });
        await supervisor.waitForIdle("mt");

        card = store.load("mt").cards.find((c) => c.id === "chat1")!;
        assert.equal(calls.length, 2);
        assert.equal(calls[1].resumed, true);
        assert.equal(calls[1].sessionId, initialSid);
        assert.equal(card.lastOutput, "Reply #2: ack");
        assert.equal(card.meta?.chatMessages?.length, 4);
      } finally {
        unregisterHarnessAdapter("mock-chat-mt");
      }
    });
  });

  it("4. Live Wiring IN & OUT: /data -> /chat -> ? propagates Turn 1 input, marks stale on edit, injects delta on Turn 2, and updates downstream", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      const seenPrompts: string[] = [];

      registerHarnessAdapter({
        id: "mock-chat-wire",
        aliases: [],
        name: "Mock Chat Wire",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: ["low"],
        defaultEffort: "low",
        run: async (p) => {
          seenPrompts.push(p.prompt);
          return {
            output: p.prompt.includes("990") ? "APPROVED_990" : "DRAFT_420",
            sessionId: p.sessionId,
            durationMs: 2,
          };
        },
      });

      try {
        store.batch("wired-chat", {
          author: "user",
          cards: [
            { id: "d1", text: "/data\nmetric,revenue\nq1,420" },
            { id: "ch1", text: "/chat [harness=mock-chat-wire model=m1 effort=low sees=wired] CFO Chat" },
            { id: "q1", text: '? contains("APPROVED_990")' },
            { id: "ok1", text: "/compute calc 990" },
          ],
          wires: [
            { fromId: "d1", toId: "ch1", kind: "flow" },
            { fromId: "ch1", toId: "q1", kind: "flow" },
            { fromId: "q1", toId: "ok1", kind: "yes" },
          ],
        });

        // Compute /data first
        await store.reactToChange("wired-chat", {
          changedCardIds: ["d1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });

        // Turn 1: prompt must receive 420
        await store.sendChatMessage("wired-chat", "ch1", "Summarize Q1 revenue", {
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("wired-chat");
        assert.ok(seenPrompts[0].includes("420"), `Turn 1 prompt should contain 420: ${seenPrompts[0]}`);
        assert.equal(store.load("wired-chat").cards.find((c) => c.id === "ok1")!.status, "skipped");

        // Edit upstream /data -> revenue: 990 -> /chat marks stale without losing chatMessages
        store.putCard("wired-chat", { id: "d1", text: "/data\nmetric,revenue\nq1,990", author: "user" });
        await store.reactToChange("wired-chat", {
          changedCardIds: ["d1"],
          origin: "commit",
          cwd: dir,
          supervisor,
        });
        let doc = store.load("wired-chat");
        const chStale = doc.cards.find((c) => c.id === "ch1")!;
        assert.equal(chStale.status, "stale");
        assert.equal(chStale.meta?.chatMessages?.length, 2, "chatMessages must be preserved when stale");

        // Turn 2: prompt receives [Updated Wired Field Inputs] with 990, and downstream ? + /compute recompute!
        await store.sendChatMessage("wired-chat", "ch1", "Re-check revenue now", {
          cwd: dir,
          supervisor,
        });
        await supervisor.waitForIdle("wired-chat");

        assert.ok(
          seenPrompts[1].includes("Updated Wired Field Inputs") && seenPrompts[1].includes("990"),
          `Turn 2 prompt should include updated wired inputs with 990: ${seenPrompts[1]}`
        );
        doc = store.load("wired-chat");
        assert.equal(doc.cards.find((c) => c.id === "ch1")!.lastOutput, "APPROVED_990");
        assert.equal(doc.cards.find((c) => c.id === "ok1")!.status, "ran");
        assert.equal(doc.cards.find((c) => c.id === "ok1")!.lastOutput, 990);
      } finally {
        unregisterHarnessAdapter("mock-chat-wire");
      }
    });
  });

  it("5. dropChatResponseAsCard creates user card to the right with 0 overlap, and resetCardSession clears chatMessages & mints new UUID", async () => {
    await withTempStore(async (store, supervisor, dir) => {
      registerHarnessAdapter({
        id: "mock-chat-dropcard",
        aliases: [],
        name: "Mock Drop Card",
        available: true,
        defaultModel: "m1",
        models: [{ id: "m1", label: "M1" }],
        efforts: [],
        defaultEffort: null,
        run: async (p) => ({
          output: "## Extracted Plan\n1. Ship v0.4.0\n2. Celebrate",
          sessionId: p.sessionId,
          durationMs: 2,
        }),
      });

      try {
        store.putCard("dropcard", {
          id: "ch",
          text: "/chat [harness=mock-chat-dropcard model=m1] Planning",
          x: 100,
          y: 100,
          author: "user",
        });

        await store.sendChatMessage("dropcard", "ch", "Give me a plan", { cwd: dir, supervisor });
        await supervisor.waitForIdle("dropcard");

        const beforeCard = store.load("dropcard").cards.find((c) => c.id === "ch")!;
        const oldSid = beforeCard.meta?.sessionId;
        const assistantMsg = beforeCard.meta?.chatMessages?.find((m) => m.role === "assistant");
        assert.ok(assistantMsg);

        const { doc, newCard } = store.dropChatResponseAsCard("dropcard", {
          cardId: "ch",
          messageId: assistantMsg.id,
          wireFromChat: true,
        });

        assert.equal(newCard.author, "agent:mock-chat-dropcard");
        assert.equal(newCard.meta?.sourceModel, "m1");
        assert.equal(newCard.meta?.sourcePrompt, "Give me a plan");
        assert.ok(newCard.text.includes("Ship v0.4.0"));
        assert.ok(newCard.x > beforeCard.x, "Dropped card should be placed to the right of /chat");
        assert.ok(
          doc.wires.some((w) => w.fromId === "ch" && w.toId === newCard.id),
          "Expected wire from /chat to dropped card"
        );

        // Assert zero bounding-box overlap between /chat and dropped card
        const chatSize = estimateVisualCardSize(beforeCard, parseCard(beforeCard.text));
        const newSize = estimateVisualCardSize(newCard, parseCard(newCard.text));
        const overlaps =
          beforeCard.x < newCard.x + newSize.w &&
          beforeCard.x + chatSize.w > newCard.x &&
          beforeCard.y < newCard.y + newSize.h &&
          beforeCard.y + chatSize.h > newCard.y;
        assert.equal(overlaps, false, "Dropped card must not overlap /chat card");

        // resetCardSession clears chatMessages and mints a brand-new sessionId
        const resetCard = store.resetCardSession("dropcard", "ch");
        assert.deepEqual(resetCard.meta?.chatMessages ?? [], []);
        assert.ok(
          resetCard.meta?.sessionId && resetCard.meta.sessionId !== oldSid,
          "resetCardSession must mint a brand-new sessionId"
        );
      } finally {
        unregisterHarnessAdapter("mock-chat-dropcard");
      }
    });
  });

  it("6. Security: renderChatMarkdown zero-XSS + URL '*' safety, actionable drop proposal gate, proposal chat_send guard & outgoing context wire", async () => {
    // (a) Adversarial XSS & URL-asterisk payloads in renderChatMarkdown
    const xssHtml = renderChatMarkdown([
      "# Heading <img src=x onerror=alert(1)>",
      "[evil1](javascript:alert(1)) and [evil2](data:text/html,<script>alert(1)</script>)",
      "[good](https://example.com/path*with*stars?a=1&b=2)",
      "| col1 | col2 |",
      "| --- | --- |",
      "| <svg onload=alert(1)> | \u0000CB0\u0000 |",
      "```html",
      "<script>alert('unclosed fence')</script>",
    ].join("\n"));

    assert.equal(/<(?:img|script|svg)\b/i.test(xssHtml), false, `Must escape raw HTML tags: ${xssHtml}`);
    assert.equal(
      /<[a-z][^>]*\bon(?:error|load)\s*=/i.test(xssHtml),
      false,
      `Must never emit inline event handlers on real HTML elements: ${xssHtml}`
    );
    assert.equal(/href\s*=\s*"(?:javascript|data):/i.test(xssHtml), false, `Must block non-http(s) links: ${xssHtml}`);
    assert.ok(xssHtml.includes("<table>"), `Pipe table right after prose line must render as <table>: ${xssHtml}`);
    assert.ok(
      xssHtml.includes('href="https://example.com/path*with*stars?a=1&amp;b=2"'),
      `Asterisks inside URLs must not corrupt href attributes with <em>: ${xssHtml}`
    );

    // (b) Actionable prompt-injected LLM reply dropped as card enters as Proposal + proposal send guard + outgoing context wire
    await withTempStore(async (store, supervisor, dir) => {
      // Unadopted /chat proposal rejects sendChatMessage
      store.putCard("chat-sec", {
        id: "prop_chat",
        text: "/chat [harness=claude model=haiku] Agent Proposed",
        author: "agent:host",
      });
      await assert.rejects(
        () => store.sendChatMessage("chat-sec", "prop_chat", "Hi", { cwd: dir, supervisor }),
        /Adopt proposal card before chatting/
      );

      // Owner /chat whose LLM reply starts with `/sh ...`: dropping as card demotes to Proposal (blocked_trust)
      store.putCard("chat-sec", {
        id: "owner_chat",
        text: "/chat [harness=claude model=haiku] Assistant",
        author: "user",
        meta: {
          sessionId: "sess-1234",
          sessionHarness: "claude",
          sessionTurnCount: 1,
          chatMessages: [
            { id: "m_u", role: "user", text: "Show command", createdAt: new Date().toISOString() },
            { id: "m_a", role: "assistant", text: "/sh echo injected_cmd", createdAt: new Date().toISOString() },
          ],
        },
      });
      // Also set lastOutput & wire /chat --context--> /reviewer
      const doc0 = store.load("chat-sec");
      doc0.cards.find((c) => c.id === "owner_chat")!.lastOutput = "Synthesized architecture notes";
      store.save(doc0, false);

      store.putCard("chat-sec", {
        id: "rev_downstream",
        text: "/ai [role=reviewer] Audit chat conclusions",
        author: "user",
      });
      store.putWire("chat-sec", {
        fromId: "owner_chat",
        toId: "rev_downstream",
        kind: "context",
        author: "user",
      });

      const compiled = compileSubgraph(store.load("chat-sec"), "rev_downstream", undefined, 1);
      assert.ok(
        compiled.promptEnvelope.includes("Synthesized architecture notes"),
        "Outgoing context wire from /chat must forward latest chat output"
      );

      const { newCard } = store.dropChatResponseAsCard("chat-sec", {
        cardId: "owner_chat",
        messageId: "m_a",
      });
      assert.notEqual(newCard.author, "user", "Actionable /sh reply dropped from LLM must not auto-grant user ownership");
      assert.equal(computeCardTrust(newCard, parseCard(newCard.text)), "proposal");
    });
  });
});
