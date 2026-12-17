// Files into a thought (CONTRACT section 44): on tinking.app a file's Tink is made the moment it is chosen, with the
// file's entry, before its bytes go up; when they are up, the thought is told (app_upload_asset with the file's id and
// the Tink) and reads what the bytes tell. That second step fills in the same entry: never a second one.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { FieldStore } from "../src/engine/runtime.js";
import { deriveAssetId } from "../src/engine/media.js";
import { toPublished } from "../src/engine/published.js";

describe("a file's Tink made before its bytes", () => {
  it("the bytes' arrival fills in the Tink's own entry, keeps its words, its place and its description", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-up-"));
    try {
      const store = new FieldStore(dir);
      const bytes = Buffer.from("not really a picture, but bytes");
      const { assetId } = deriveAssetId("My photo.png", "image/png", bytes);
      assert.equal(assetId.slice(0, 10), createHash("sha256").update(bytes).digest("hex").slice(0, 10));
      // The page's put_card: the Tink with its file, as the page knows it.
      const att = { assetId, name: assetId.slice(11), originalName: "My photo.png", mimeType: "image/png", sizeBytes: bytes.length, kind: "image" as const, createdAt: "2026-12-17T00:00:00.000Z", alt: "A red door" };
      const card = store.putCard("f", { text: `Before the rain\n[[file:assets/${assetId}]]`, x: 40, y: 60, w: 272, h: 180, meta: { attachments: [att] } });
      // The bytes are up: the thought is told.
      store.uploadAsset("f", { filename: "My photo.png", mimeType: "image/png", buffer: bytes, cardId: card.id, author: "user" });
      const now = store.load("f").cards.find((c) => c.id === card.id)!;
      assert.equal(now.meta?.attachments?.length, 1, "one entry, not two");
      assert.equal(now.meta!.attachments![0]!.assetId, assetId);
      assert.equal(now.meta!.attachments![0]!.alt, "A red door", "its description stays");
      assert.equal(now.text, `Before the rain\n[[file:assets/${assetId}]]`, "its words as they were");
      assert.deepEqual([now.x, now.y, now.w], [40, 60, 272], "where it landed");
      // A published copy carries the picture's description (its owner's words), never the file's hidden ones.
      const pub = toPublished(store.load("f")).field;
      assert.equal(pub.cards[0]!.meta?.attachments?.[0]?.alt, "A red door");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
