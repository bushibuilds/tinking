// Release R3 in the engine: a Tink's face (the same rules as the service's), thoughts known by their
// anchor's face and not by a name, New thought without a name (an f- id), re-tink between this computer's
// thoughts, and search that puts a Tink id or a thought id first.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { faceLabel, faceOf, faceWords, readableName } from "../src/engine/face.js";
import { handleAppSync } from "../src/mcp/sync.js";

function withStore(fn: (store: FieldStore) => void | Promise<void>): () => Promise<void> {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-r3-"));
    try {
      await fn(new FieldStore(dir));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}
const pic = (assetId: string, extra: Record<string, unknown> = {}) => ({
  attachments: [{ assetId, name: assetId.replace(/^[0-9a-f]{10}-/, ""), mimeType: "image/gif", sizeBytes: 9, kind: "image" as const, createdAt: "", ...extra }],
});

describe("a Tink's face", () => {
  it("is the first line of its words, 60 characters at most, in its style", () => {
    assert.deepEqual(faceOf({ id: "a", text: "# Cities that remember\nmore" }), { kind: "text", words: "Cities that remember" });
    const long = faceOf({ id: "a", text: "x".repeat(80), meta: { textStyle: { preset: "serif" } } });
    assert.equal(long.words.length, 60);
    assert.ok(long.words.endsWith("…"));
    assert.deepEqual(long.textStyle, { preset: "serif" });
    assert.equal(faceOf({ id: "a", text: "/compute avg gap" }).words, "avg gap");
    assert.equal(faceOf({ id: "a", text: "/data\n| a |" }).words, "/data");
  });

  it("is a picture's readable name: no token, no hash, no extension, no path", () => {
    const f = faceOf({ id: "card_1", text: "[[file:assets/0cec2be902-ascetic-user-interfaces-.gif]]", meta: pic("0cec2be902-ascetic-user-interfaces-.gif") });
    assert.equal(f.kind, "picture");
    assert.equal(f.words, "ascetic user interfaces");
    assert.equal(f.assetId, "0cec2be902-ascetic-user-interfaces-.gif");
    // Its own title (the owner's engine has it) comes first; a line that is only the file's name is not words.
    assert.equal(faceOf({ id: "c", text: "ascetic-user-interfaces-.gif\n[[file:assets/0cec2be902-ascetic-user-interfaces-.gif]]", meta: pic("0cec2be902-ascetic-user-interfaces-.gif", { about: "Moths at night · a caption" }) }).words, "Moths at night");
    assert.equal(faceOf({ id: "c", text: "my caption [[file:assets/0cec2be902-a.gif]]", meta: pic("0cec2be902-a.gif") }).words, "my caption");
    assert.equal(readableName("assets/0cec2be902-george_washington.jpeg"), "george washington");
  });

  it("knows sounds, videos and files; an empty Tink; else Tink and the end of its id", () => {
    const one = (mimeType: string, kind: string) => faceOf({ id: "x", text: "", meta: { attachments: [{ assetId: "abcdef0123-talk.m4a", name: "talk.m4a", mimeType, kind }] } });
    assert.deepEqual([one("audio/mp4", "audio").kind, one("video/mp4", "video").kind, one("application/pdf", "document").kind], ["sound", "video", "file"]);
    assert.equal(one("audio/mp4", "audio").words, "talk");
    assert.deepEqual(faceOf({ id: "x", text: "   " }), { kind: "empty", words: "Empty Tink" });
    assert.equal(faceOf({ id: "card_1234abcd", text: "[[field:elsewhere]]" }).words, "Tink 34abcd");
    assert.deepEqual(faceOf(null), { kind: "empty", words: "Empty Tink" });
  });

  it("reads aloud with who made it, how many Tinks and how many re-tinks", () => {
    assert.equal(faceLabel({ kind: "picture", words: "ascetic user interfaces" }, { by: "tink", tinks: 6 }), "Picture: ascetic user interfaces, by @tink, 6 Tinks");
    assert.equal(faceLabel({ kind: "text", words: "my bus comes every 10m…" }, { by: "@tink", tinks: 5, retinks: 12 }), "my bus comes every 10m…, by @tink, 5 Tinks, re-tinked 12 times");
    assert.equal(faceWords("see [[file:assets/0cec2be902-ascetic_ui.png]] here"), "see ascetic ui here");
  });
});

describe("thoughts by their faces", () => {
  it("New thought asks no name: an f- id, no title; a named one (the AI tools) still works", withStore(async (store) => {
    const made = (await handleAppSync(store, { action: "create_field", field: "main" }, { cwd: "/" })) as unknown as { field: string };
    assert.match(made.field, /^f-[0-9a-f]{10}$/);
    assert.equal(store.load(made.field).title, undefined);
    const named = (await handleAppSync(store, { action: "create_field", field: "main", to: "Pricing ideas" }, { cwd: "/" })) as unknown as { field: string };
    assert.equal(named.field, "pricing-ideas");
  }));

  it("field_faces: each thought's anchor face, newest first; the old title only as words to search by", withStore(async (store) => {
    store.createField("Old name");
    const blank = store.createField().id;
    await new Promise((r) => setTimeout(r, 5));
    store.putCard("old-name", { id: "a1", text: "Moths at the window", x: 0, y: 0 });
    const r = (await handleAppSync(store, { action: "field_faces", field: "main" }, { cwd: "/" })) as unknown as { faces: Array<{ id: string; face: { words: string }; tinks: number; title?: string }> };
    const old = r.faces.find((f) => f.id === "old-name")!;
    assert.equal(old.face.words, "Moths at the window");
    assert.equal(old.title, "Old name");
    assert.equal(old.tinks, 1);
    assert.equal(r.faces.find((f) => f.id === blank)!.face.words, "Empty thought");
    assert.equal(r.faces[0]!.id, "old-name", "the one changed last comes first");
    const peek = (await handleAppSync(store, { action: "peek_field", field: "main", to: "old-name" }, { cwd: "/" })) as unknown as { title: string };
    assert.equal(peek.title, "Moths at the window");
  }));

  it("retink_card copies a Tink into another thought with its style and files, marked, and never runs it", withStore(async (store) => {
    store.putCard("from", { id: "src", text: "/sh echo hi", x: 10, y: 20, color: "sage", meta: { textStyle: { preset: "serif" }, ...pic("0cec2be902-a.gif") } });
    store.putCard("to", { id: "there", text: "Already here", x: 0, y: 0 });
    const r = (await handleAppSync(store, { action: "retink_card", field: "to", to: "from", cardId: "src", x: 400, y: 300 }, { cwd: "/" })) as unknown as { cardId: string; field: string };
    assert.equal(r.field, "to");
    const copy = store.load("to").cards.find((c) => c.id === r.cardId)!;
    assert.equal(copy.text, "/sh echo hi");
    assert.deepEqual([copy.x, copy.y, copy.color], [400, 300, "sage"]);
    assert.deepEqual(copy.meta?.textStyle, { preset: "serif" });
    assert.equal(copy.meta?.attachments?.[0]?.assetId, "0cec2be902-a.gif");
    assert.equal(copy.meta?.provenance?.originField, "from");
    assert.equal(copy.meta?.provenance?.originCardId, "src");
    assert.equal(copy.meta?.provenance?.forkedFromField, "from");
    assert.notEqual(copy.status, "running");
    const gone = (await handleAppSync(store, { action: "retink_card", field: "to", to: "from", cardId: "nope" }, { cwd: "/" })) as unknown as { refused?: string };
    assert.equal(gone.refused, "That Tink is not there any more.");
  }));

  it("search puts a Tink id or a thought id first, with or without #", withStore(async (store) => {
    store.putCard("alpha", { id: "card_1234abcd", text: "first words", x: 0, y: 0 });
    store.putCard("beta", { id: "b1", text: "mentions card_1234abcd in passing", x: 0, y: 0 });
    const s1 = (await handleAppSync(store, { action: "search", field: "alpha", query: "#card_1234abcd" }, { cwd: "/" })) as unknown as { results: Array<{ field: string; cardId: string }> };
    assert.deepEqual(s1.results.map((r) => r.cardId), ["card_1234abcd"]);
    const s0 = (await handleAppSync(store, { action: "search", field: "alpha", query: "card_1234abcd" }, { cwd: "/" })) as unknown as { results: Array<{ field: string; cardId: string }> };
    assert.deepEqual(s0.results.map((r) => r.cardId), ["card_1234abcd", "b1"]);
    const s2 = (await handleAppSync(store, { action: "search", field: "alpha", query: "beta" }, { cwd: "/" })) as unknown as { results: Array<{ field: string; cardId: string }> };
    assert.deepEqual(s2.results[0], { field: "beta", cardId: "b1", kind: "card", x: 0, y: 0, snippet: "mentions card_1234abcd in passing" });
  }));
});
