import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { parseFieldFile } from "../src/engine/runtime.js";
import { parsePublished, publishedFiles, publishedToDocument, toPublished } from "../src/engine/published.js";
import { handleAppSync } from "../src/mcp/sync.js";
import { cleanCollaborator, cleanProvenance, cleanTextStyle, isDarkBackdrop, parseFieldBackdrop } from "../src/types.js";
import { extractFieldPortalTargets, isPureFieldPortalText, slugifyPortalTarget } from "../src/ui/wave2-cards.js";
import { collaboratorOf, isPortalOrMapLine } from "../src/ui/render.js";

describe("A Field has a backdrop of its own", () => {
  it("reads a name, a colour, and an optional background picture assetId + fit", () => {
    assert.deepEqual(parseFieldBackdrop("bone"), { color: "#ebe6da" });
    assert.deepEqual(parseFieldBackdrop("Black"), { color: "#0c0c0b" });
    assert.deepEqual(parseFieldBackdrop("#ABC"), { color: "#aabbcc" });
    assert.deepEqual(parseFieldBackdrop({ color: "#102030" }), { color: "#102030" });
    assert.deepEqual(
      parseFieldBackdrop({ color: "#111111", assetId: "0123456789-bg.webp", fit: "contain" }),
      { color: "#111111", assetId: "0123456789-bg.webp", fit: "contain" },
    );
    assert.deepEqual(
      parseFieldBackdrop({ assetId: "0123456789-bg.png", fit: "cover" }),
      { color: "#ffffff", assetId: "0123456789-bg.png", fit: "cover" },
    );
    assert.deepEqual(
      parseFieldBackdrop({ color: "#102030", assetId: "../bad.png" }),
      { color: "#102030" },
    );
    assert.equal(parseFieldBackdrop("url(javascript:1)"), null);
    assert.equal(parseFieldBackdrop("red"), null);
    assert.equal(isDarkBackdrop("#0c0c0b"), true);
    assert.equal(isDarkBackdrop("#ebe6da"), false);
  });

  it("is saved with the Field, sent to the page, and taken back", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-backdrop-"));
    try {
      const store = new FieldStore(dir);
      store.putCard("wall", { id: "a", text: "hello", x: 0, y: 0 });
      const set = await handleAppSync(store, { action: "set_backdrop", field: "wall", backdrop: "blueprint" });
      assert.deepEqual(store.load("wall").backdrop, { color: "#1f4e8c" });
      const told = set as { backdrop?: unknown; doc?: { backdrop?: unknown } };
      assert.deepEqual(told.backdrop ?? told.doc?.backdrop, { color: "#1f4e8c" }, "the page is told");
      await assert.rejects(() => handleAppSync(store, { action: "set_backdrop", field: "wall", backdrop: "plaid" }));
      assert.deepEqual(store.load("wall").backdrop, { color: "#1f4e8c" }, "a backdrop that names nothing changes nothing");
      await handleAppSync(store, { action: "set_backdrop", field: "wall", backdrop: null });
      assert.equal(store.load("wall").backdrop, undefined);
      assert.equal(store.load("wall").cards.length, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stores an uploaded image backdrop without creating a Tink, includes it in publishedFiles, and round-trips textStyle", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-backdrop-img-"));
    try {
      const store = new FieldStore(dir);
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      );
      store.setBackdrop("poster", { color: "#0c0c0b" });
      const asset = store.uploadBackdrop("poster", {
        filename: "grain.png",
        mimeType: "image/png",
        buffer: png,
        fit: "cover",
      });
      const loaded = store.load("poster");
      assert.equal(loaded.cards.length, 0, "uploading a backdrop picture creates no Tink");
      assert.deepEqual(loaded.backdrop, { color: "#0c0c0b", assetId: asset.assetId, fit: "cover" });

      // TextStyle cleaning, round-trip, and clearing
      assert.deepEqual(
        cleanTextStyle({ size: 140, font: "serif", weight: "bold", italic: true, align: "center", color: "#FF2E4C", extra: "dropped" }),
        { size: 96, font: "serif", weight: "bold", italic: true, align: "center", color: "#ff2e4c" },
      );
      store.putCard("poster", {
        id: "headline",
        text: "Frameless thought",
        x: 40,
        y: 60,
        meta: { textStyle: { size: 42, font: "serif", weight: "bold", align: "center", color: "#f5f5f3" } },
      });
      const { field, files } = toPublished(store.load("poster"));
      assert.ok(publishedFiles(field).includes(asset.assetId), "backdrop assetId is included in publishedFiles");
      assert.ok(files.some((f) => f.assetId === asset.assetId), "toPublished lists the backdrop file");
      const reparsed = parsePublished(JSON.stringify(field));
      assert.deepEqual(reparsed.backdrop, { color: "#0c0c0b", assetId: asset.assetId, fit: "cover" });
      assert.deepEqual(reparsed.cards[0]?.meta?.textStyle, {
        size: 42,
        font: "serif",
        weight: "bold",
        align: "center",
        color: "#f5f5f3",
      });
      const imported = publishedToDocument(reparsed);
      assert.deepEqual(imported.backdrop, { color: "#0c0c0b", assetId: asset.assetId, fit: "cover" });
      assert.deepEqual(imported.cards[0]?.meta?.textStyle, reparsed.cards[0]?.meta?.textStyle);

      // Clearing textStyle removes it from existing card meta
      store.putCard("poster", {
        id: "headline",
        text: "Frameless thought",
        x: 40,
        y: 60,
        meta: { textStyle: undefined },
      });
      assert.equal(store.load("poster").cards[0]?.meta?.textStyle, undefined);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("shows its picture as Fill, Fit, Framed or Tiled: the new names are kept, published and read back, the old ones still work", () => {
    const id = "0123456789-bg.png";
    for (const fit of ["cover", "contain", "framed", "tiled"] as const) {
      assert.deepEqual(parseFieldBackdrop({ color: "#111111", assetId: id, fit }), { color: "#111111", assetId: id, fit });
    }
    assert.deepEqual(parseFieldBackdrop({ color: "#111111", assetId: id, fit: "stretch" }), { color: "#111111", assetId: id }, "an unknown fit is Fill");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-backdrop-fit-"));
    try {
      const store = new FieldStore(dir);
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
      const asset = store.uploadBackdrop("wall", { filename: "grain.png", mimeType: "image/png", buffer: png, fit: "tiled" });
      store.putCard("wall", { id: "a", text: "hello", x: 0, y: 0 });
      assert.deepEqual(store.load("wall").backdrop, { color: "#ffffff", assetId: asset.assetId, fit: "tiled" });
      // Another picture keeps the way the last one was shown.
      store.uploadBackdrop("wall", { filename: "grain2.png", mimeType: "image/png", buffer: png });
      assert.equal(store.load("wall").backdrop?.fit, "tiled");
      store.setBackdrop("wall", { color: "#222222", assetId: asset.assetId, fit: "framed" });
      const reparsed = parsePublished(JSON.stringify(toPublished(store.load("wall")).field));
      assert.deepEqual(reparsed.backdrop, { color: "#222222", assetId: asset.assetId, fit: "framed" }, "published and read back");
      assert.deepEqual(publishedToDocument(reparsed).backdrop, reparsed.backdrop);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("round-trips Spatial Git provenance, collaborator handles, and cross-handle [[field:@handle/slug]] portals", () => {
    assert.equal(cleanCollaborator("@Alice-9"), "alice-9");
    assert.equal(cleanCollaborator("bad handle!"), undefined);
    assert.deepEqual(
      cleanProvenance({
        author: "@Alice",
        originHandle: "@Alice",
        originField: "Ideas-2026",
        originCardId: "card_42",
        forkedFromHandle: "Bob",
        forkedFromField: "Scratch",
        extra: "ignored",
      }),
      {
        author: "alice",
        originHandle: "alice",
        originField: "ideas-2026",
        originCardId: "card_42",
        forkedFromHandle: "bob",
        forkedFromField: "scratch",
      },
    );

    assert.equal(slugifyPortalTarget("@Alice/My Room"), "@alice/my-room");
    assert.equal(isPureFieldPortalText("[[field:@alice/design-notes]]"), true);
    assert.equal(isPureFieldPortalText("/portal @Alice/Design Notes"), true);
    assert.equal(isPortalOrMapLine("/portal @Alice/Design Notes"), true);
    assert.deepEqual(
      extractFieldPortalTargets("See [[field:@Alice/My_Room]] and [[field:local-room]]"),
      ["@alice/my_room", "local-room"],
    );

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-prov-"));
    try {
      const store = new FieldStore(dir);
      const saved = store.putCard("collab", {
        id: "c1",
        text: "Pulled from the Collective",
        x: 10,
        y: 20,
        author: "agent:maya",
        origin: "model",
        meta: {
          collaborator: "@Maya",
          provenance: {
            author: "alice",
            originHandle: "alice",
            originField: "cosmos",
            originCardId: "orig-1",
          },
        },
      });
      assert.equal(collaboratorOf(saved), "@maya");
      assert.equal(collaboratorOf({ ...saved, meta: undefined }), "@maya");
      const { field } = toPublished(store.load("collab"));
      const parsed = parsePublished(JSON.stringify(field));
      assert.equal(parsed.cards[0]?.meta?.collaborator, "maya");
      assert.deepEqual(parsed.cards[0]?.meta?.provenance, {
        author: "alice",
        originHandle: "alice",
        originField: "cosmos",
        originCardId: "orig-1",
      });
      const doc = publishedToDocument(parsed);
      assert.deepEqual(doc.cards[0]?.meta?.provenance, parsed.cards[0]?.meta?.provenance);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a backdrop on a stranger's Field file", () => {
  const file = (backdrop: unknown) => JSON.stringify({ version: 1, name: "x", cards: [], boxes: [], wires: [], backdrop });
  it("keeps its colour, as Background offers it", () => {
    assert.deepEqual(parseFieldFile(file({ color: "blueprint" })).backdrop, { color: "#1f4e8c" });
    assert.deepEqual(parseFieldFile(file({ color: "#F3CFD3" })).backdrop, { color: "#f3cfd3" });
    assert.deepEqual(parseFieldFile(file("rose")).backdrop, { color: "#f3cfd3" });
  });
  it("drops a hostile value, and never brings a picture along", () => {
    for (const bad of ["red; background:url(https://evil.example/x)", "#12345g", "url(x)", { color: "</style><script>" }, { color: 7 }, [], null, "#1f4e8c\" onload=\"x"]) {
      assert.equal(parseFieldFile(file(bad)).backdrop, undefined, JSON.stringify(bad));
    }
    assert.deepEqual(parseFieldFile(file({ color: "#000000", assetId: "../../secret.png", fit: "tiled" })).backdrop, { color: "#000000" });
    assert.deepEqual(parseFieldFile(file({ color: "black", assetId: "backdrop-abc.png", fit: "tiled" })).backdrop, { color: "#0c0c0b" });
  });
});
