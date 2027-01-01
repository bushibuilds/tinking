import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { analyzeBoardDna } from "../src/engine/board-dna.js";
import { answerOps } from "../src/engine/answer.js";
import { compileSubgraph, ingestLocalAgentFiles } from "../src/engine/index.js";
import { addsOf, trustedCopy } from "../src/cli/runner.js";
import { storeAssetBuffer } from "../src/engine/media.js";
import type { AttachmentItem, Box, Card, FieldDocument, Wire } from "../src/types.js";

function makeCard(id: string, text: string, over: Partial<Card> = {}): Card {
  return {
    id,
    x: 0,
    y: 0,
    w: 248,
    h: 98,
    text,
    color: "paper",
    boxId: null,
    locked: false,
    author: "user",
    adoptedHash: null,
    status: "idle",
    lastOutput: null,
    lastError: null,
    lastRunAt: null,
    createdAt: "2027-01-01T00:00:00Z",
    updatedAt: "2027-01-01T00:00:00Z",
    ...over,
  };
}

function makeBox(id: string, title: string, over: Partial<Box> = {}): Box {
  return {
    id,
    title,
    x: 0,
    y: 0,
    w: 400,
    h: 400,
    color: "paper",
    locked: false,
    author: "user",
    ...over,
  };
}

function makeWire(id: string, fromId: string, toId: string, kind: Wire["kind"] = "context", over: Partial<Wire> = {}): Wire {
  return {
    id,
    fromId,
    toId,
    kind,
    label: "",
    author: "user",
    armedHash: null,
    ...over,
  };
}

function makeDoc(cards: Card[], boxes: Box[] = [], wires: Wire[] = [], over: Partial<FieldDocument> = {}): FieldDocument {
  return {
    version: 1,
    revision: 1,
    name: "f-test",
    title: "Opensource Medical",
    updatedAt: "2027-01-01T00:00:00Z",
    camera: { x: 0, y: 0, zoom: 1 },
    cards,
    boxes,
    wires,
    ...over,
  };
}

/** Valid minimal 1x1 PNG buffer. */
function minimalPng(): Buffer {
  return Buffer.from(
    "89504e470d0a1a0a0000000d494844520000000400000002080600000056c24f880000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
    "hex",
  );
}

/** Valid minimal 1-triangle binary STL buffer (84 + 50 = 134 bytes). */
function minimalBinaryStl(): Buffer {
  const buf = Buffer.alloc(134);
  buf.write("open-source nebulizer adapter", 0, "ascii");
  buf.writeUInt32LE(1, 80); // 1 triangle
  return buf;
}

describe("Human Spatial AI — Pointing Wire Scope & Board DNA", () => {
  it("pointing wire from AI prompt to a card inside a Box pulls the whole Box into scope", () => {
    const box = makeBox("box_devices", "More open-source medical devices", { x: 300, y: 4000, w: 1200, h: 2000 });
    const c1 = makeCard("card_d1", "Glia Stethoscope\nhttps://github.com/GliaX/Stethoscope", { boxId: box.id, x: 340, y: 4060, author: "agent:claude-code" });
    const c2 = makeCard("card_d2", "OpenFlexure Microscope\nhttps://openflexure.org/", { boxId: box.id, x: 700, y: 4060, author: "agent:claude-code" });
    const prompt = makeCard("card_ask", "/agy [mode=auto] now lay these out better and provide supporting screenshots", { x: -128, y: 4511 });
    const wire = makeWire("wire_point", prompt.id, c1.id, "flow");
    const doc = makeDoc([prompt, c1, c2], [box], [wire]);

    const step = compileSubgraph(doc, prompt.id, undefined, 1);
    assert.equal(step.scope?.mode, "wired");
    const seenIds = new Set([...step.trustedContext, ...step.untrustedNotes].map((e) => e.sourceId));
    assert.ok(seenIds.has(c1.id), "pointed card must be in scope");
    assert.ok(seenIds.has(c2.id), "sibling card inside pointed card's Box must be in scope");
  });

  it("downstream /ai -> /ai pipeline wire does NOT pull downstream AI card into upstream context", () => {
    const a1 = makeCard("card_a1", "/ai Step 1 generate ideas", { x: 0, y: 0 });
    const a2 = makeCard("card_a2", "/ai Step 2 critique ideas", { x: 500, y: 0 });
    const doc = makeDoc([a1, a2], [], [makeWire("w_pipe", a1.id, a2.id, "flow")]);

    const step = compileSubgraph(doc, a1.id, undefined, 1);
    assert.equal(step.scope?.mode, "none");
    assert.equal(step.trustedContext.length, 0);
    assert.equal(step.untrustedNotes.length, 0);
  });

  it("deictic board-layout prompt promotes to field scope unless [sees=none] is explicit", () => {
    const note = makeCard("card_n1", "OpenPCR thermocycler", { x: 200, y: 100 });
    const askDeictic = makeCard("card_ask1", "/agy now lay these out better", { x: 0, y: 0 });
    const askExplicitNone = makeCard("card_ask2", "/agy [sees=none] now lay these out better", { x: 0, y: 300 });
    const doc = makeDoc([note, askDeictic, askExplicitNone]);

    const s1 = compileSubgraph(doc, askDeictic.id, undefined, 1);
    assert.equal(s1.scope?.mode, "field");
    assert.ok(s1.trustedContext.some((e) => e.sourceId === note.id));

    const s2 = compileSubgraph(doc, askExplicitNone.id, undefined, 1);
    assert.equal(s2.scope?.mode, "none");
  });

  it("analyzeBoardDna summarizes freeform personality, media vernacular, typography, hubs, boxes, and 3 open anchors", () => {
    const title = makeCard("c_title", "Open Source Medical", {
      x: 0,
      y: -1200,
      w: 760,
      h: 140,
      meta: { textStyle: { size: 92, weight: "bold", bg: "solid", fill: "#2563eb", color: "#ffffff" } },
    });
    const browser = makeCard("c_web", "/browser https://openhardware.science/", {
      x: -400,
      y: 0,
      w: 1020,
      h: 820,
      meta: { userResized: true, userResizedH: true },
    });
    const heroPhoto = makeCard("c_photo", "[[file:assets/aabbccddee-neb.jpg]]", {
      x: 800,
      y: 0,
      w: 540,
      h: 420,
      meta: {
        imageCardMode: "frameless",
        attachments: [{ assetId: "aabbccddee-neb.jpg", name: "neb.jpg", mimeType: "image/jpeg", sizeBytes: 50_000, kind: "image", createdAt: "2027-01-01T00:00:00Z" }],
      },
    });
    const stl1 = makeCard("c_stl1", "[[file:assets/1122334455-part1.stl]]", {
      x: 600,
      y: 520,
      w: 280,
      h: 240,
      meta: { attachments: [{ assetId: "1122334455-part1.stl", name: "part1.stl", mimeType: "model/stl", sizeBytes: 12_000, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] },
    });
    const stl2 = makeCard("c_stl2", "[[file:assets/2233445566-part2.stl]]", {
      x: 920,
      y: 520,
      w: 280,
      h: 240,
      meta: { attachments: [{ assetId: "2233445566-part2.stl", name: "part2.stl", mimeType: "model/stl", sizeBytes: 12_000, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] },
    });
    const docCard = makeCard("c_doc", "[[file:assets/3344556677-guide.pdf]]", {
      x: 1240,
      y: 520,
      w: 660,
      h: 760,
      meta: { attachments: [{ assetId: "3344556677-guide.pdf", name: "guide.pdf", mimeType: "application/pdf", sizeBytes: 90_000, kind: "document", createdAt: "2027-01-01T00:00:00Z" }] },
    });
    const asker = makeCard("c_ask", "/agy lay out", { x: -100, y: 1500 });
    const box = makeBox("box_1", "Devices", { x: 200, y: 1400, w: 900, h: 1000 });
    const wires = [
      makeWire("w1", stl1.id, heroPhoto.id, "context"),
      makeWire("w2", stl2.id, heroPhoto.id, "context"),
      makeWire("w3", docCard.id, heroPhoto.id, "context"),
    ];
    const doc = makeDoc([title, browser, heroPhoto, stl1, stl2, docCard, asker], [box], wires, { backdrop: { color: "#0c0f14" } });

    const dna = analyzeBoardDna(doc, asker.id);
    assert.match(dna, /## Board DNA/);
    assert.match(dna, /#0c0f14 \(dark\)/);
    assert.match(dna, /freeform open-canvas/);
    assert.match(dna, /\/browser windows/);
    assert.match(dna, /3D models/);
    assert.match(dna, /size=92/);
    assert.match(dna, /c_photo/);
    assert.match(dna, /box_1 "Devices"/);
    assert.match(dna, /Open canvas anchors/);
    assert.match(dna, /1\. Right gallery:/);
    assert.match(dna, /2\. Below board:/);
    assert.match(dna, /3\. Left gallery:/);
  });
});

describe("Human Spatial AI — answerOps Layouts, Typography, Media & Box-Hijack Prevention", () => {
  it("supports typography brackets, /browser sizing, and strips leading meta-narration slop", () => {
    const asker = makeCard("c_ask", "/agy make visual cards", { x: 0, y: 0 });
    const doc = makeDoc([asker]);
    const reply = [
      "I've reorganized the board below with visual cards.",
      "---",
      "[size=52 bg=solid fill=#2563eb ink=#ffffff align=center] Diagnostic Tools",
      "---",
      "[w=960 h=640] /browser https://openflexure.org/",
    ].join("\n");

    const ops = answerOps(doc, asker, reply, "agent:antigravity");
    assert.ok(ops);
    assert.equal(ops.cards?.length, 2, "leading meta-narration card should be stripped");
    const header = ops.cards![0]!;
    assert.equal(header.text, "Diagnostic Tools");
    assert.deepEqual(header.meta?.textStyle, { size: 52, bg: "solid", fill: "#2563eb", color: "#ffffff", align: "center" });
    assert.ok((header.w ?? 0) >= 360);

    const web = ops.cards![1]!;
    assert.equal(web.text, "/browser https://openflexure.org/");
    assert.equal(web.w, 960);
    assert.equal(web.h, 640);
    assert.equal(web.meta?.userResized, true);
    assert.equal(web.meta?.userResizedH, true);
  });

  it("[layout=vignettes] produces unboxed floating display headlines and zero wrapper boxes", () => {
    const asker = makeCard("c_ask", "/agy organize visually", { x: 0, y: 0 });
    const doc = makeDoc([asker]);
    const reply = [
      "[layout=vignettes]",
      "=== Diagnostics",
      "/browser https://openflexure.org/",
      "---",
      "Sub-micron 3D-printed microscope",
      "=== Respiratory",
      "/browser https://github.com/GliaX",
      "---",
      "Field-tested stethoscope & tourniquet",
    ].join("\n");

    const ops = answerOps(doc, asker, reply, "agent:antigravity");
    assert.ok(ops);
    assert.equal(ops.boxes?.length ?? 0, 0, "vignettes layout must not emit giant wrapper boxes");
    assert.ok((ops.cards?.length ?? 0) >= 6, "2 floating display headers + 4 content cards");
    assert.ok(ops.cards!.every((c) => c.boxId === null), "all vignette cards must be unboxed");
    const headers = ops.cards!.filter((c) => (c.meta?.textStyle?.size ?? 0) >= 40 && c.meta?.textStyle?.bg === "solid");
    assert.equal(headers.length, 2);
  });

  it("[layout=constellation] places title pill above hero, arrays satellites radially, and auto-wires them", () => {
    const asker = makeCard("c_ask", "/agy build constellation", { x: 0, y: 0 });
    const doc = makeDoc([asker]);
    const stlAtt: AttachmentItem = {
      assetId: "1122334455-adapter.stl",
      name: "adapter.stl",
      mimeType: "model/stl",
      sizeBytes: 134,
      kind: "model3d",
      createdAt: "2027-01-01T00:00:00Z",
    };
    const pdfAtt: AttachmentItem = {
      assetId: "6677889900-manual.pdf",
      name: "manual.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
      kind: "document",
      createdAt: "2027-01-01T00:00:00Z",
    };
    const extraAttachments = new Map<string, AttachmentItem>([
      [stlAtt.assetId, stlAtt],
      [pdfAtt.assetId, pdfAtt],
    ]);
    const reply = [
      "[layout=constellation]",
      "[size=48 bg=solid fill=#2563eb ink=#ffffff] Glia Stethoscope",
      "---",
      "[role=hero] /browser https://github.com/GliaX/Stethoscope",
      "---",
      `[[file:assets/${stlAtt.assetId}]]`,
      "---",
      `[[file:assets/${pdfAtt.assetId}]]`,
    ].join("\n");

    const ops = answerOps(doc, asker, reply, "agent:antigravity", undefined, [], {}, { extraAttachments });
    assert.ok(ops);
    assert.equal(ops.cards?.length, 4);
    const title = ops.cards!.find((c) => c.text === "Glia Stethoscope")!;
    const hero = ops.cards!.find((c) => c.meta?.role === "hero")!;
    const stl = ops.cards!.find((c) => c.text.includes(stlAtt.assetId))!;
    const pdf = ops.cards!.find((c) => c.text.includes(pdfAtt.assetId))!;
    assert.ok((title.y ?? 0) < (hero.y ?? 0), "title pill should stand above hero");
    assert.equal(stl.w, 300);
    assert.equal(stl.h, 250);
    assert.equal(stl.meta?.imageCardMode, "frameless");
    assert.equal(pdf.w, 660);
    assert.equal(pdf.h, 760);
    assert.ok(ops.wires!.some((w) => w.fromId === stl.id && w.toId === hero.id), "STL satellite auto-wired to hero");
    assert.ok(ops.wires!.some((w) => w.fromId === pdf.id && w.toId === hero.id), "PDF satellite auto-wired to hero");
  });

  it("prevents unboxed cards from landing inside existing doc.boxes rects", () => {
    const existingBox = makeBox("box_old", "Existing", { x: 400, y: 0, w: 600, h: 600 });
    const asker = makeCard("c_ask", "/agy place note", { x: 0, y: 0 });
    const doc = makeDoc([asker], [existingBox]);
    const ops = answerOps(doc, asker, "Open note\n@ 500,200", "agent:antigravity");
    assert.ok(ops);
    const placed = ops.cards![0]!;
    const cx = (placed.x ?? 0) + (placed.w ?? 248) / 2;
    const cy = (placed.y ?? 0) + 50;
    const inside = cx >= existingBox.x && cx <= existingBox.x + existingBox.w && cy >= existingBox.y && cy <= existingBox.y + existingBox.h;
    assert.equal(inside, false, "unboxed card must be nudged clear of existing box rect");
  });

  it("nudges colliding display section banners UP above their row cards instead of pushing them underneath", () => {
    const rowCard = makeCard("c_row", "Glia device card", { x: 600, y: 400, w: 420, h: 140 });
    const asker = makeCard("c_ask", "/agy organize", { x: 0, y: 0 });
    const doc = makeDoc([asker, rowCard]);
    const ops = answerOps(
      doc,
      asker,
      "[size=56 bg=solid fill=#b45309 ink=#ffffff] Field Care\n@ 600,340",
      "agent:antigravity",
    );
    assert.ok(ops);
    const banner = ops.cards![0]!;
    assert.ok((banner.y ?? 0) < rowCard.y, `banner y=${banner.y} must stay ABOVE row card y=${rowCard.y}`);
  });
});

describe("Human Spatial AI — Local File Ingestion & Cloud Runner Sync", () => {
  it("ingestLocalAgentFiles validates binary STL/PNG, rejects HTML-as-STL and path traversal, and respects allowLocal", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-ingest-"));
    try {
      const cwd = path.join(tmp, "work");
      const dataDir = path.join(tmp, "data");
      const dl = path.join(cwd, "downloads");
      fs.mkdirSync(dl, { recursive: true });
      fs.mkdirSync(dataDir, { recursive: true });

      fs.writeFileSync(path.join(dl, "part.stl"), minimalBinaryStl());
      fs.writeFileSync(path.join(dl, "photo.png"), minimalPng());
      fs.writeFileSync(path.join(dl, "fake.stl"), "<!DOCTYPE html><html><body>404 Not Found</body></html>");
      fs.writeFileSync(path.join(tmp, "escape.png"), minimalPng());

      const raw = [
        "[[attach:downloads/part.stl]]",
        "[[attach:downloads/photo.png]]",
        "[[attach:downloads/fake.stl]]",
        "[[attach:../escape.png]]",
      ].join("\n");

      const blocked = ingestLocalAgentFiles(raw, cwd, dataDir, false);
      assert.equal(blocked.attachments.size, 0);
      assert.equal(blocked.text, raw);

      const ok = ingestLocalAgentFiles(raw, cwd, dataDir, true);
      assert.equal(ok.attachments.size, 2, "only valid binary STL and PNG should be ingested");
      const kinds = new Set([...ok.attachments.values()].map((a) => a.kind));
      assert.ok(kinds.has("model3d"));
      assert.ok(kinds.has("image"));
      assert.ok(!ok.text.includes("[[attach:"), "all attach tokens must be resolved or stripped");
      assert.equal((ok.text.match(/\[\[file:assets\//g) ?? []).length, 2);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("trustedCopy preserves passive pointing wires while dropping outgoing runnable wires", () => {
    const prompt = makeCard("c_ask", "/agy organize", { x: 0, y: 0 });
    const note = makeCard("c_note", "Device list", { x: 300, y: 0 });
    const nextAi = makeCard("c_next", "/ai downstream", { x: 600, y: 0 });
    const box = makeBox("b1", "Group");
    const doc = makeDoc(
      [prompt, note, nextAi],
      [box],
      [
        makeWire("w_note", prompt.id, note.id, "flow"),
        makeWire("w_box", prompt.id, box.id, "context"),
        makeWire("w_ai", prompt.id, nextAi.id, "flow"),
      ],
    );

    const copy = trustedCopy(doc, "f-test", prompt.id);
    const wireIds = new Set(copy.wires.map((w) => w.id));
    assert.ok(wireIds.has("w_note"), "passive note pointing wire kept");
    assert.ok(wireIds.has("w_box"), "box pointing wire kept");
    assert.equal(wireIds.has("w_ai"), false, "runnable downstream AI wire dropped");
  });

  it("addsOf preserves [[file:assets/...]], queues uploadAssets with sha256, forwards rich meta, and diffs moves text/meta", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-adds-"));
    try {
      const att = storeAssetBuffer(tmp, "valve.stl", "model/stl", minimalBinaryStl());
      const existing = makeCard("c_old", "Old text", { x: 100, y: 100 });
      const before = makeDoc([existing]);
      const updatedExisting: Card = {
        ...existing,
        text: "Updated headline",
        x: 500,
        meta: { textStyle: { size: 48, bg: "solid", fill: "#2563eb", color: "#ffffff" } },
      };
      const addedCard = makeCard("c_new", `[[file:assets/${att.assetId}]]`, {
        x: 900,
        y: 100,
        w: 300,
        h: 250,
        author: "agent:antigravity",
        meta: {
          sourceStepId: "c_ask",
          sourceTurn: 1,
          imageCardMode: "frameless",
          userResized: true,
          userResizedH: true,
          attachments: [att],
        },
      });
      const after = makeDoc([updatedExisting, addedCard]);

      const adds = addsOf(before, after, tmp, true, "c_ask");
      assert.equal(adds.cards.length, 1);
      assert.ok(String(adds.cards[0]!.text).includes(`[[file:assets/${att.assetId}]]`));
      assert.equal(adds.uploadAssets?.length, 1);
      assert.equal(adds.uploadAssets![0]!.assetId, att.assetId);
      assert.equal(adds.uploadAssets![0]!.sha256.length, 64);
      const addedMeta = adds.cards[0]!.meta as Record<string, unknown>;
      assert.equal(addedMeta.sourceStepId, "c_ask");
      assert.equal(addedMeta.imageCardMode, "frameless");
      assert.equal((addedMeta.attachments as AttachmentItem[]).length, 1);

      assert.equal(adds.moves?.length, 1);
      assert.equal(adds.moves![0]!.text, "Updated headline");
      assert.deepEqual((adds.moves![0]!.meta as Record<string, unknown>).textStyle, {
        size: 48,
        bg: "solid",
        fill: "#2563eb",
        color: "#ffffff",
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
