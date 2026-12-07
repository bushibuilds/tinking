import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  FieldStore,
  estimateVisualCardSize,
  parseCard,
} from "../src/engine/index.js";
import type { Box, Card, FieldDocument } from "../src/types.js";

interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function cardRect(card: Card): Rect {
  const size = estimateVisualCardSize(card, parseCard(card.text));
  return { id: card.id, x: card.x, y: card.y, w: size.w, h: size.h };
}

function boxRect(box: Box): Rect {
  return { id: box.id, x: box.x, y: box.y, w: box.w, h: box.h };
}

function rectsOverlap(a: Rect, b: Rect, padX = 0, padY = 0): boolean {
  return (
    a.x < b.x + b.w + padX &&
    a.x + a.w + padX > b.x &&
    a.y < b.y + b.h + padY &&
    a.y + a.h + padY > b.y
  );
}

function assertZeroCardOverlaps(doc: FieldDocument, minPadX = 0, minPadY = 0): void {
  const rects = doc.cards.map(cardRect);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      assert.equal(
        rectsOverlap(a, b, minPadX, minPadY),
        false,
        `Card overlap detected (pad ${minPadX}x${minPadY}) between ${a.id} (${a.x},${a.y} ${a.w}x${a.h}) and ${b.id} (${b.x},${b.y} ${b.w}x${b.h})`
      );
    }
  }
}

function withTempStore(fn: (store: FieldStore, dir: string) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-zero-overlap-"));
  const store = new FieldStore(dir);
  return Promise.resolve()
    .then(() => fn(store, dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

describe("Wave 4 — Zero-Overlap Visual Layout & Automatic Spacing Engine", () => {
  it("1. Worst-case bunched agent placement: 10 cards at (100, 100) have 0 overlaps and >= 28px clearance", async () => {
    await withTempStore((store) => {
      const payloads = [
        "**Architecture Brief**\nThis is a long multi-line note explaining the full ingestion pipeline, retry semantics, and SLO budgets across three regions.",
        "/data\nservice,errors,latency_ms\nauth,2,45\nbilling,14,210\nsearch,7,185\ningest,0,30",
        "/ask Which rollout strategy should we pick?\n1. Canary 5%\n2. Blue/Green\n3. Shadow traffic",
        "/compute filter errors > 5 | sort -latency_ms | pick service,errors,latency_ms",
        "/ai [role=reviewer] Audit the error budget and propose concrete remediation steps for billing & search.",
        "∴ Result\nSummary of findings:\n- Billing p99 spiked\n- Search queue backed up\n- Recommend autoscaling",
        "/sh echo 'checking cluster health' && uname -s",
        "**Checklist**\n- [ ] Verify DB pool\n- [ ] Check Redis memory\n- [x] Confirm alerts",
        "/ai [role=coder] Patch the retry backoff jitter so thundering herd does not saturate the gateway.",
        "Plain idea note with extra commentary to force wrapping over several visual lines on the card face.",
      ];

      for (let i = 0; i < payloads.length; i++) {
        store.putCard("bunched", {
          id: `c_${i}`,
          text: payloads[i],
          x: 100,
          y: 100,
          author: "agent:claude-code",
        });
      }

      const doc = store.load("bunched");
      assert.equal(doc.cards.length, 10);
      assertZeroCardOverlaps(doc, 0, 0);

      // Verify >= 28px clearance between every pair along at least one axis
      const rects = doc.cards.map(cardRect);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
          const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
          const clearance = Math.max(gapX, gapY);
          assert.ok(
            clearance >= 28,
            `Expected >= 28px clearance between ${a.id} and ${b.id}, got ${clearance.toFixed(1)}px`
          );
        }
      }
    });
  });

  it("2. Box packing & Box-vs-Box ripple: box_a auto-expands for 6 cards and pushes box_b + members down >= 48px", async () => {
    await withTempStore((store) => {
      store.putBox("boxes", {
        id: "box_a",
        title: "Branch A — Ingestion",
        x: 100,
        y: 100,
        w: 360,
        h: 200,
        author: "agent:antigravity",
      });
      store.putBox("boxes", {
        id: "box_b",
        title: "Branch B — Analytics",
        x: 100,
        y: 260, // intentionally overlapping / tightly packed below box_a
        w: 360,
        h: 200,
        author: "agent:antigravity",
      });

      // Place a member inside box_b first
      store.putCard("boxes", {
        id: "b_member",
        text: "Analytics consumer spec",
        boxId: "box_b",
        author: "agent:antigravity",
      });

      // Drop 6 cards into box_a
      for (let i = 0; i < 6; i++) {
        store.putCard("boxes", {
          id: `a_card_${i}`,
          text: `**Step A${i + 1}**\nDetailed specification for ingestion stage ${i + 1} with validation rules.`,
          boxId: "box_a",
          author: "agent:antigravity",
        });
      }

      const doc = store.load("boxes");
      const boxA = doc.boxes.find((b) => b.id === "box_a")!;
      const boxB = doc.boxes.find((b) => b.id === "box_b")!;
      const membersA = doc.cards.filter((c) => c.boxId === "box_a");
      const membersB = doc.cards.filter((c) => c.boxId === "box_b");

      assert.equal(membersA.length, 6);
      assert.equal(membersB.length, 1);

      // Every member of box_a must fit completely inside box_a
      for (const m of membersA) {
        const r = cardRect(m);
        assert.ok(r.x >= boxA.x, `${m.id}.x (${r.x}) < boxA.x (${boxA.x})`);
        assert.ok(r.y >= boxA.y, `${m.id}.y (${r.y}) < boxA.y (${boxA.y})`);
        assert.ok(
          r.x + r.w <= boxA.x + boxA.w,
          `${m.id} right (${r.x + r.w}) overflows boxA right (${boxA.x + boxA.w})`
        );
        assert.ok(
          r.y + r.h <= boxA.y + boxA.h,
          `${m.id} bottom (${r.y + r.h}) overflows boxA bottom (${boxA.y + boxA.h})`
        );
      }

      // Every member of box_b must still be inside box_b after ripple
      for (const m of membersB) {
        const r = cardRect(m);
        assert.ok(r.x >= boxB.x && r.x + r.w <= boxB.x + boxB.w);
        assert.ok(r.y >= boxB.y && r.y + r.h <= boxB.y + boxB.h);
      }

      // 0 pairwise card overlaps across the entire field
      assertZeroCardOverlaps(doc, 0, 0);

      // box_a and box_b must have >= 48px clearance
      const rA = boxRect(boxA);
      const rB = boxRect(boxB);
      const boxGapX = Math.max(rB.x - (rA.x + rA.w), rA.x - (rB.x + rB.w));
      const boxGapY = Math.max(rB.y - (rA.y + rA.h), rA.y - (rB.y + rB.h));
      const boxClearance = Math.max(boxGapX, boxGapY);
      assert.ok(
        boxClearance >= 48,
        `Expected >= 48px box-to-box clearance between box_a and box_b, got ${boxClearance.toFixed(1)}px`
      );
    });
  });

  it("3. Dynamic growth ripple: unfurling OG image on top card and running /data on middle card ripples bottom cards with 0 overlap", async () => {
    await withTempStore(async (store, dir) => {
      // 3 vertically stacked cards
      store.batch("ripple", {
        author: "user",
        autoLayout: false,
        cards: [
          { id: "top", text: "Reference link card", x: 120, y: 100 },
          {
            id: "mid",
            text: "/data\nservice,errors,latency\nauth,1,40\nbilling,12,240\nsearch,8,190",
            x: 120,
            y: 230,
          },
          { id: "bot", text: "Downstream summary notes", x: 120, y: 400 },
        ],
      });

      const beforeBotY = store.load("ripple").cards.find((c) => c.id === "bot")!.y;

      // Unfurl an OpenGraph link with an SVG thumbnail onto the top card
      const tinySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#0ea5e9"/></svg>`;
      const mockFetch: typeof fetch = async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/og")) {
          return new Response(
            `<!doctype html><html><head>
              <meta property="og:title" content="Distributed Systems Primer" />
              <meta property="og:description" content="Visual field architecture with zero overlap." />
              <meta property="og:image" content="/cover.svg" />
            </head><body>ok</body></html>`,
            { status: 200, headers: { "content-type": "text/html" } }
          );
        }
        return new Response(tinySvg, {
          status: 200,
          headers: { "content-type": "image/svg+xml" },
        });
      };

      await store.addLink("ripple", {
        url: "https://93.184.216.34/og",
        cardId: "top",
        author: "user",
        customFetch: mockFetch,
      });

      // Run /data on middle card so it gains a live array output (mini-table)
      await store.run("ripple", { cwd: dir });

      const afterDoc = store.load("ripple");
      const afterBotY = afterDoc.cards.find((c) => c.id === "bot")!.y;
      assert.ok(
        afterBotY > beforeBotY,
        `Expected bottom card to ripple downward (was y=${beforeBotY}, now y=${afterBotY})`
      );
      assertZeroCardOverlaps(afterDoc, 0, 0);
    });
  });

  it("4. field_batch(autoLayout: true) zero-coordinate 12-card, 2-box, 14-wire workflow: topological L->R & 0 overlaps", async () => {
    await withTempStore((store) => {
      store.batch("zero-coord", {
        author: "user",
        autoLayout: true,
        boxes: [
          { id: "b_ctx1", title: "SLO Context" },
          { id: "b_ctx2", title: "Runbook Policies" },
        ],
        cards: [
          // 4 context cards inside 2 boxes (no x, y!)
          { id: "ctx1", text: "Max p99 latency: 200ms", boxId: "b_ctx1" },
          { id: "ctx2", text: "Error budget: 0.1%", boxId: "b_ctx1" },
          { id: "ctx3", text: "Always canary before full rollout", boxId: "b_ctx2" },
          { id: "ctx4", text: "Notify on-call on sev-1", boxId: "b_ctx2" },
          // 8 DAG cards (no x, y!)
          { id: "n1", text: "/data\nservice,errors,ms\nauth,1,40\nbilling,15,320\nsearch,8,210" },
          { id: "n2", text: "/compute filter errors > 5 | sort -ms" },
          { id: "n3", text: "? count > 0" },
          { id: "n4", text: "/ai [role=reviewer] Triage high-error services" },
          { id: "n5", text: "/compute calc 0" },
          { id: "n6", text: "/ai [role=coder] Draft remediation patch" },
          { id: "n7", text: "/sh echo 'verify patch'" },
          { id: "n8", text: "/ai [role=writer] Summarize incident report" },
        ],
        wires: [
          // Context wires from boxes + cards
          { fromId: "b_ctx1", toId: "n4", kind: "context" },
          { fromId: "b_ctx2", toId: "n6", kind: "context" },
          { fromId: "ctx1", toId: "n2", kind: "context" },
          { fromId: "ctx2", toId: "n3", kind: "context" },
          { fromId: "ctx3", toId: "n6", kind: "context" },
          { fromId: "ctx4", toId: "n8", kind: "context" },
          // Forward flow / branch wires (8 wires -> 14 total)
          { fromId: "n1", toId: "n2", kind: "flow" },
          { fromId: "n2", toId: "n3", kind: "flow" },
          { fromId: "n3", toId: "n4", kind: "yes" },
          { fromId: "n3", toId: "n5", kind: "no" },
          { fromId: "n4", toId: "n6", kind: "flow" },
          { fromId: "n6", toId: "n7", kind: "flow" },
          { fromId: "n7", toId: "n8", kind: "flow" },
          { fromId: "n5", toId: "n8", kind: "flow" },
        ],
      });

      const doc = store.load("zero-coord");
      assert.equal(doc.cards.length, 12);
      assert.equal(doc.boxes.length, 2);
      assert.equal(doc.wires.length, 14);

      // 0 pairwise card overlaps across all 12 cards
      assertZeroCardOverlaps(doc, 0, 0);

      // Boxes themselves must not overlap each other
      const b1 = boxRect(doc.boxes[0]);
      const b2 = boxRect(doc.boxes[1]);
      assert.equal(rectsOverlap(b1, b2, 0, 0), false, "Boxes must not overlap each other");

      // Forward flow wires must progress strictly left-to-right (from.x < to.x)
      const cardMap = new Map(doc.cards.map((c) => [c.id, c]));
      for (const w of doc.wires) {
        if (w.kind === "flow" || w.kind === "yes" || w.kind === "no") {
          const from = cardMap.get(w.fromId);
          const to = cardMap.get(w.toId);
          assert.ok(from && to);
          assert.ok(
            from.x < to.x,
            `Expected left-to-right flow for ${w.fromId} (x=${from.x}) -> ${w.toId} (x=${to.x})`
          );
        }
      }
    });
  });
});
