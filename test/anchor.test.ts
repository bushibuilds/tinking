// Every Tink is a Tink. The anchor of a thought is the first one made, unless the owner chose
// another; a Tink with a thought behind it is a deep Tink (meta.deep). Engine side: the document
// carries the chosen anchor (anchorTinkId), undo and redo, files, publishing, the page's sync.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { anchorOf, cleanDeep } from "../src/engine/anchor.js";
import { parsePublished, toPublished } from "../src/engine/published.js";
import { handleAppSync } from "../src/mcp/sync.js";

function withStore(fn: (store: FieldStore) => void | Promise<void>): () => Promise<void> {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-anchor-"));
    try {
      await fn(new FieldStore(dir));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

/** Three Tinks made one after the other (each a moment later), the first made last in reading order. */
function three(store: FieldStore): void {
  store.putCard("t", { id: "first", text: "The first thought", x: 600, y: 400 });
  const d = store.load("t");
  d.cards[0]!.createdAt = "2026-12-01T00:00:00.000Z";
  store.save(d, false);
  store.putCard("t", { id: "second", text: "Second", x: 0, y: 0 });
  store.putCard("t", { id: "third", text: "Third", x: 300, y: 0 });
}

describe("the anchor of a thought", () => {
  it("is the first Tink made by default, not the first in reading order", withStore((store) => {
    three(store);
    const doc = store.load("t");
    assert.equal(doc.anchorTinkId, undefined, "nothing chosen");
    assert.equal(anchorOf(doc)?.id, "first");
    assert.equal(anchorOf({ cards: [] }), undefined, "no Tinks, no anchor");
  }));

  it("is never a Tink someone else added (open collaboration) unless the owner chose it", () => {
    const theirs = { id: "b1", createdAt: "2026-01-01T00:00:00.000Z", meta: { collaborator: "bo" } };
    const mine = { id: "a9", createdAt: "2026-02-01T00:00:00.000Z" };
    assert.equal(anchorOf({ cards: [theirs, mine] })?.id, "a9", "the owner's, though made later");
    assert.equal(anchorOf({ cards: [theirs] }), undefined, "only someone else's: no anchor (an empty thought)");
    assert.equal(anchorOf({ anchorTinkId: "b1", cards: [theirs, mine] })?.id, "b1", "chosen by the owner");
    const pub = toPublished({ name: "t", cards: [{ ...theirs, text: "Buy now", x: 0, y: 0, w: 200, h: 80, author: "agent:bo" }], boxes: [], wires: [], strokes: [] } as never).field;
    assert.equal(pub.anchorTinkId, undefined, "the published form names no anchor");
  });

  it("can be changed by the owner, undone and redone", withStore(async (store) => {
    three(store);
    await handleAppSync(store, { action: "set_anchor", field: "t", cardId: "third" });
    assert.equal(store.load("t").anchorTinkId, "third");
    assert.equal(anchorOf(store.load("t"))?.id, "third");
    store.undo("t");
    assert.equal(anchorOf(store.load("t"))?.id, "first", "undo puts the first back");
    store.redo("t");
    assert.equal(anchorOf(store.load("t"))?.id, "third", "redo makes it the anchor again");
    await assert.rejects(() => handleAppSync(store, { action: "set_anchor", field: "t", cardId: "nope" }), /No Tink nope/);
    assert.equal(store.load("t").anchorTinkId, "third", "a Tink that is not there changes nothing");
    await handleAppSync(store, { action: "set_anchor", field: "t" });
    assert.equal(store.load("t").anchorTinkId, undefined, "none: back to the default");
  }));

  it("tells the page in the delta", withStore(async (store) => {
    three(store);
    const rev = store.load("t").revision ?? 0;
    const d = (await handleAppSync(store, { action: "set_anchor", field: "t", cardId: "second", clientRevision: rev })) as { delta?: boolean; anchorTinkId?: string | null };
    assert.equal(d.delta, true);
    assert.equal(d.anchorTinkId, "second");
  }));

  it("falls to the next oldest Tink when the anchor is deleted, and comes back with undo", withStore((store) => {
    three(store);
    store.deleteCard("t", "first");
    assert.equal(anchorOf(store.load("t"))?.id, "second", "the next oldest");
    store.undo("t");
    assert.equal(anchorOf(store.load("t"))?.id, "first");
    store.setAnchor("t", "third");
    store.deleteCard("t", "third");
    assert.equal(anchorOf(store.load("t"))?.id, "first", "a chosen anchor deleted: the oldest left");
  }));

  it("is set by a batch (an id of the batch included), and a wrong one refuses the batch", withStore((store) => {
    three(store);
    store.batch("t", { cards: [{ id: "lead", text: "New lead", x: 0, y: 300 }], anchor: "lead" });
    assert.equal(anchorOf(store.load("t"))?.id, "lead");
    assert.throws(() => store.batch("t", { cards: [{ id: "x", text: "x" }], anchor: "ghost" }), /No Tink ghost/);
    assert.equal(store.load("t").cards.some((c) => c.id === "x"), false, "nothing of the refused batch stays");
    store.batch("t", { anchor: null });
    assert.equal(anchorOf(store.load("t"))?.id, "first");
    assert.match(store.renderSummary(store.load("t")), /^Anchor: `first` \(the oldest Tink\)/m, "field_read says which Tink it is");
  }));

  it("goes with a file and comes back", withStore((store) => {
    three(store);
    store.setAnchor("t", "third");
    store.putCard("t", { id: "second", text: "Second", meta: { deep: "deeper-one" } });
    const raw = JSON.stringify(store.load("t"));
    const back = store.importField(raw, "copy");
    assert.equal(back.doc.anchorTinkId, "third");
    assert.equal(back.doc.cards.find((c) => c.id === "second")?.meta?.deep, "deeper-one");
    // A file that names a Tink it does not hold has no chosen anchor.
    const odd = store.importField(raw.replace('"anchorTinkId":"third"', '"anchorTinkId":"ghost"'), "odd");
    assert.equal(odd.doc.anchorTinkId, undefined);
  }));

  it("is published as it is now, so the Collective shows the same Tink", withStore((store) => {
    three(store);
    const up = toPublished(store.load("t")).field;
    assert.equal(up.anchorTinkId, "first", "the default goes up by its id (the service reads anchorTinkId)");
    store.setAnchor("t", "second");
    store.putCard("t", { id: "third", text: "Third", meta: { deep: "@tink/deeper-one" } });
    const again = parsePublished(JSON.stringify(toPublished(store.load("t")).field));
    assert.equal(again.anchorTinkId, "second");
    assert.equal(again.cards.find((c) => c.id === "third")?.meta?.deep, "@tink/deeper-one");
    const home = store.importPublished(again, "home");
    assert.equal(anchorOf(home.doc)?.id, "second");
  }));
});

describe("a deep Tink", () => {
  it("keeps only a thought's id, or @handle/id, as what it opens; null takes it away", withStore((store) => {
    assert.equal(cleanDeep("Ideas-2"), "ideas-2");
    assert.equal(cleanDeep("@tink/plan"), "@tink/plan");
    for (const bad of ["", "../x", "a b", "@x/y", "javascript:1", 7]) assert.equal(cleanDeep(bad), undefined, String(bad));
    store.putCard("t", { id: "a", text: "A", meta: { deep: "../../etc" } });
    assert.equal(store.load("t").cards[0]!.meta?.deep, undefined, "a target that is not an id is not kept");
    store.putCard("t", { id: "a", text: "A", meta: { deep: "inner" } });
    assert.equal(store.load("t").cards[0]!.meta?.deep, "inner");
    assert.match(store.renderSummary(store.load("t")), /\[deep: opens inner\]/);
    store.putCard("t", { id: "a", text: "A", meta: { deep: null as unknown as string } });
    assert.equal(store.load("t").cards[0]!.meta?.deep, undefined);
  }));

  it("reaches the page as a change of the Tink", withStore(async (store) => {
    store.putCard("t", { id: "a", text: "A" });
    const rev = store.load("t").revision ?? 0;
    const d = (await handleAppSync(store, { action: "put_card", field: "t", card: { id: "a", text: "A", meta: { deep: "inner" } }, clientRevision: rev })) as { updatedCards?: Array<{ id: string; meta?: { deep?: string } }> };
    assert.equal(d.updatedCards?.find((c) => c.id === "a")?.meta?.deep, "inner");
  }));
});
