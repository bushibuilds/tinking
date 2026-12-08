// The scope chip's picture count must not make a sync slow on a big Field.
// Run this file on its own (timing): node --test dist/test/scope-speed.test.mjs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { annotateCards, FieldStore, parseCard, ScopeIndex } from "../src/engine/index.js";
import type { Card, FieldDocument } from "../src/types.js";

/** The judge's case: 25,000 cards, 500 AI cards seeing the Field, 8,334 picture cards, 5,000 wires. */
function bigField(): FieldDocument {
  const cards: Card[] = [];
  const boxes = [];
  for (let b = 0; b < 250; b++) boxes.push({ id: `b${b}`, title: "B", x: 0, y: 0, w: 10, h: 10, color: "paper", locked: false, author: "user" });
  for (let i = 0; i < 25000; i++) {
    cards.push({
      id: `c${i}`, x: i, y: 0, w: 10, h: 10,
      text: i % 50 === 0 ? `/ai [sees=field] q${i}` : `note ${i}`,
      color: "paper", boxId: `b${i % 250}`, locked: false, author: "user", adoptedHash: null,
      status: "idle", lastOutput: null, lastError: null, lastRunAt: null, createdAt: "", updatedAt: "",
      ...(i % 3 === 0
        ? { meta: {
            attachments: [{ assetId: `a${i}`, name: "x.png", mimeType: "image/png", sizeBytes: 1, kind: "image" as const, createdAt: "" }],
            unfurls: { u: { url: "https://example.com/u", domain: "example.com", kind: "webpage" as const, title: "u", previewAssetId: `p${i}`, fetchedAt: "" } },
          } }
        : {}),
    } as Card);
  }
  const wires = [];
  for (let i = 0; i < 5000; i++) {
    wires.push({ id: `w${i}`, fromId: `c${i * 5 + 1}`, toId: `c${(i * 50) % 25000}`, kind: i % 2 ? "flow" : "context", label: "", author: "user", armedHash: null, createdAt: "" });
  }
  return { version: 1, revision: 0, name: "big", updatedAt: "", camera: { x: 0, y: 0, zoom: 1 }, cards, boxes, wires } as unknown as FieldDocument;
}

describe("Scope chip picture counts at 25,000 cards", () => {
  it("500 Field-scope AI cards over 8,334 picture cards: no nearest-picture search, and enrich stays fast", () => {
    const doc = bigField();
    assert.equal(doc.cards.filter((c) => c.meta?.attachments).length, 8334);
    assert.equal(doc.cards.filter((c) => c.text.startsWith("/ai")).length, 500);

    // Counting operations: totals answer every card; the bounded nearest search never runs.
    const idx = new ScopeIndex(doc);
    const parsed = new Map(doc.cards.map((c) => [c.id, parseCard(c.text)]));
    annotateCards(doc, doc.cards, (c) => parsed.get(c.id)!, idx);
    assert.equal(idx.work.fallbacks, 0);
    assert.equal(idx.work.nearestVisits, 0);
    const ai = doc.cards.find((c) => c.id === "c0")!;
    assert.equal(ai.meta?.scope?.pictures, 8);
    assert.equal(ai.meta?.scope?.picturesInScope, 8334 * 2);

    // Time: main takes about 20-35 ms here; the old count took 1,300 ms or more.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-scope-speed-"));
    try {
      const store = new FieldStore(dir);
      const times: number[] = [];
      for (let r = 0; r < 9; r++) {
        const t = performance.now();
        store.enrich(doc);
        times.push(performance.now() - t);
      }
      times.shift();
      times.sort((a, b) => a - b);
      const median = times[times.length >> 1]!;
      assert.ok(median < 120, `enrich median ${median.toFixed(1)} ms (times ${times.map((t) => t.toFixed(0)).join(", ")})`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("when large pictures make the byte limit decide, the nearest search is bounded by the picture cards", () => {
    const doc = bigField();
    // Every picture 1 MB: only five fit in 5 MB, so which ones are nearest matters.
    for (const c of doc.cards) if (c.meta?.attachments) c.meta.attachments[0]!.sizeBytes = 1_000_000;
    doc.wires = []; // no wired sources: the Field's nearest pictures decide
    const idx = new ScopeIndex(doc);
    const parsed = new Map(doc.cards.map((c) => [c.id, parseCard(c.text)]));
    annotateCards(doc, doc.cards, (c) => parsed.get(c.id)!, idx);
    assert.ok(idx.work.fallbacks > 0);
    // At most one pass over the picture cards per AI card that needed it (K = 8 is enough here).
    assert.ok(idx.work.nearestVisits <= idx.work.fallbacks * 8334, `${idx.work.nearestVisits} visits`);
    // The own card's picture, then nearest: 1 MB pictures and 0-byte link previews: 8 fit.
    assert.equal(doc.cards.find((c) => c.id === "c0")!.meta?.scope?.pictures, 8);
  });
});
