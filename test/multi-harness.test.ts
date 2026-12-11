import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const binPath = path.join(repoRoot, "bin/tinking.mjs");
const stdioModUrl = pathToFileURL(
  path.join(repoRoot, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js")
).href;

describe("Multi-Harness Concurrency — Antigravity + Claude Code sharing one dataDir", () => {
  it("reports dual presence, preserves 100% of concurrent writes with monotonic revision, and enforces atomic field_claim_step handoff", async () => {
    assert.ok(fs.existsSync(binPath), `Expected bundled CLI at ${binPath}`);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-multi-harness-"));
    const { StdioClientTransport } = await import(stdioModUrl);

    const agyTransport = new StdioClientTransport({
      command: process.execPath,
      args: [
        binPath,
        "mcp",
        "--data-dir",
        tmpDir,
        "--harness",
        "antigravity",
        "--agent-name",
        "Google Antigravity",
      ],
      env: {
        ...process.env,
        TINKING_APP_HTML: path.join(repoRoot, "dist/canvas.html"),
      },
    });

    const claudeTransport = new StdioClientTransport({
      command: process.execPath,
      args: [
        binPath,
        "mcp",
        "--data-dir",
        tmpDir,
        "--harness",
        "claude-code",
        "--agent-name",
        "Claude Code",
      ],
      env: {
        ...process.env,
        TINKING_APP_HTML: path.join(repoRoot, "dist/canvas.html"),
      },
    });

    // The Antigravity client shows the Tinking page (it adopts for the human below), so it declares MCP Apps.
    const agyClient = new Client({ name: "agy-harness-test", version: "0.2.0" }, { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } as never });
    const claudeClient = new Client({ name: "claude-harness-test", version: "0.2.0" }, { capabilities: {} });

    try {
      await Promise.all([
        agyClient.connect(agyTransport),
        claudeClient.connect(claudeTransport),
      ]);

      // Trigger presence heartbeat on both harnesses
      await Promise.all([
        agyClient.callTool({ name: "field_agents", arguments: { field: "collab" } }),
        claudeClient.callTool({ name: "field_agents", arguments: { field: "collab" } }),
      ]);

      // 1. Verify field_agents reports BOTH antigravity and claude-code active
      const agentsRes = await agyClient.callTool({
        name: "field_agents",
        arguments: { field: "collab" },
      });
      assert.ok(!agentsRes.isError);
      const agentsStruct = agentsRes.structuredContent as Record<string, any>;
      const harnesses = (agentsStruct?.presence ?? []).map((p: any) => p.harness);
      assert.ok(harnesses.includes("antigravity"), `Missing antigravity in presence: ${JSON.stringify(harnesses)}`);
      assert.ok(harnesses.includes("claude-code"), `Missing claude-code in presence: ${JSON.stringify(harnesses)}`);

      // 2. Concurrent writes from BOTH processes simultaneously -> 0 lost updates + monotonic revision
      const writes: Array<Promise<unknown>> = [];
      for (let i = 0; i < 6; i++) {
        writes.push(
          agyClient.callTool({
            name: "field_put_card",
            arguments: {
              field: "collab",
              id: `agy_${i}`,
              text: `Antigravity note #${i}`,
            },
          })
        );
        writes.push(
          claudeClient.callTool({
            name: "field_put_card",
            arguments: {
              field: "collab",
              id: `claude_${i}`,
              text: `Claude Code note #${i}`,
            },
          })
        );
      }
      const writeResults = await Promise.all(writes);
      for (const r of writeResults as Array<{ isError?: boolean }>) {
        assert.ok(!r.isError, "Concurrent field_put_card should not fail");
      }

      const readAfter = await agyClient.callTool({
        name: "field_read",
        arguments: { field: "collab" },
      });
      const collabSnap = readAfter.structuredContent as Record<string, any>;
      const cardIds = new Set((collabSnap?.doc?.cards ?? []).map((c: any) => c.id));
      assert.equal(cardIds.size, 12, `Expected all 12 concurrent cards, got ${cardIds.size}`);
      for (let i = 0; i < 6; i++) {
        assert.ok(cardIds.has(`agy_${i}`), `Lost card agy_${i}`);
        assert.ok(cardIds.has(`claude_${i}`), `Lost card claude_${i}`);
      }
      assert.ok(
        (collabSnap?.doc?.revision ?? 0) >= 12,
        `Expected monotonic revision >= 12, got ${collabSnap?.doc?.revision}`
      );

      // 3. Atomic field_claim_step mutual exclusion + Wave 1 -> Wave 2 handoff
      await agyClient.callTool({
        name: "field_batch",
        arguments: {
          field: "handoff",
          cards: [
            { id: "c_step", text: "/claude-code Draft API migration plan" },
            { id: "c_verify", text: "/antigravity Verify migration plan and run checks" },
          ],
          wires: [{ id: "w_ho", fromId: "c_step", toId: "c_verify", kind: "flow" }],
        },
      });

      // Human adopts & arms all via app_adopt_and_arm
      const adoptRes = await agyClient.callTool({
        name: "app_adopt_and_arm",
        arguments: { action: "adopt_all", field: "handoff" },
      });
      assert.ok(!adoptRes.isError);

      // Run -> Wave 1 c_step is ready
      const run1 = await agyClient.callTool({
        name: "field_run",
        arguments: { field: "handoff" },
      });
      const run1Struct = run1.structuredContent as Record<string, any>;
      assert.equal(run1Struct?.report?.pendingAgentSteps?.length, 1);
      assert.equal(run1Struct?.report?.pendingAgentSteps?.[0]?.cardId, "c_step");

      // claude-code claims c_step -> succeeds
      const claimOk = await claudeClient.callTool({
        name: "field_claim_step",
        arguments: { field: "handoff", cardId: "c_step" },
      });
      assert.ok(!claimOk.isError, "claude-code should successfully claim c_step");

      // antigravity tries to claim c_step while running -> cleanly rejected!
      const claimConflict = await agyClient.callTool({
        name: "field_claim_step",
        arguments: { field: "handoff", cardId: "c_step" },
      });
      assert.equal(
        claimConflict.isError,
        true,
        "antigravity attempting to claim already-claimed c_step must be rejected"
      );

      // claude-code completes c_step -> hands off Wave 2 (c_verify) to antigravity!
      const complete1 = await claudeClient.callTool({
        name: "field_complete_step",
        arguments: {
          field: "handoff",
          cardId: "c_step",
          output: "Migration plan drafted with zero-downtime steps",
        },
      });
      assert.ok(!complete1.isError);
      const complete1Struct = complete1.structuredContent as Record<string, any>;
      assert.equal(
        complete1Struct?.report?.pendingAgentSteps?.some((s: any) => s.cardId === "c_verify"),
        true,
        "Wave 2 c_verify should now be pending for antigravity"
      );

      // antigravity claims & completes Wave 2 c_verify
      const claim2 = await agyClient.callTool({
        name: "field_claim_step",
        arguments: { field: "handoff", cardId: "c_verify" },
      });
      assert.ok(!claim2.isError);

      const complete2 = await agyClient.callTool({
        name: "field_complete_step",
        arguments: {
          field: "handoff",
          cardId: "c_verify",
          output: "Verified and approved",
        },
      });
      assert.ok(!complete2.isError);
      const complete2Struct = complete2.structuredContent as Record<string, any>;
      assert.equal(complete2Struct?.report?.pendingAgentSteps?.length ?? 0, 0);
    } finally {
      await Promise.all([
        agyClient.close().catch(() => {}),
        claudeClient.close().catch(() => {}),
      ]);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
