import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { analyzeBoardDna } from "../src/engine/board-dna.js";
import { applyArchipelagoLayout, rebalanceVerticalStripTo2D } from "../src/engine/archipelago.js";
import { answerOps } from "../src/engine/answer.js";
import { compileSubgraph, estimateVisualCardSize, ingestLocalAgentFiles } from "../src/engine/index.js";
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
    assert.match(dna, /Current canvas footprint:/);
    assert.match(dna, /Open 2D canvas anchors/);
    assert.match(dna, /1\. East Wing:/);
    assert.match(dna, /2\. West Wing:/);
    assert.match(dna, /3\. North-East Gallery:/);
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

  it("parses same-line `[size=56 ...] @ x,y` without leaking `@ x,y` onto card text", () => {
    const asker = makeCard("c_ask", "/agy clean up", { x: -128, y: 4511 });
    const doc = makeDoc([asker]);
    const reply = [
      "[size=56 weight=bold bg=solid fill=#0284c7 ink=#ffffff w=1160] @ 128,-5831",
      "PROJECT FREEAIR · OPEN-SOURCE NEBULIZER",
    ].join("\n");

    const ops = answerOps(doc, asker, reply, "agent:antigravity");
    assert.ok(ops);
    assert.equal(ops.cards?.length, 1);
    const banner = ops.cards![0]!;
    assert.equal(banner.text, "PROJECT FREEAIR · OPEN-SOURCE NEBULIZER");
    assert.equal(banner.x, 0, "asker.x (-128) + 128 = 0");
    assert.equal(banner.y, -1320, "asker.y (4511) - 5831 = -1320");
    assert.equal(banner.w, 1160);
    assert.equal(banner.meta?.textStyle?.fill, "#0284c7");
  });
});

describe("Human Spatial AI — 2D Spatial Archipelago & Vertical Strip Rebalancer", () => {
  it("applyArchipelagoLayout builds a widescreen 2D compass landscape and preserves human radial constellations", () => {
    const thesis = makeCard("c_thesis", "AI + Open Source Medical", { x: 0, y: 0, w: 1200, h: 180 });
    const asker = makeCard("c_ask", "/agy clean up", { x: -100, y: 4000 });
    // Human radial constellation (hero + 3 radial STLs with custom offsets)
    const hero = makeCard("c_neb", "Nebulizer Hero", { x: 500, y: 200, w: 480, h: 520 });
    const stl1 = makeCard("c_stl1", "[[file:assets/1111111111-a.stl]]", { x: 100, y: 800, w: 280, h: 240 });
    const stl2 = makeCard("c_stl2", "[[file:assets/2222222222-b.stl]]", { x: 500, y: 860, w: 280, h: 240 });
    const stl3 = makeCard("c_stl3", "[[file:assets/3333333333-c.stl]]", { x: 900, y: 780, w: 280, h: 240 });
    const origDx1 = stl1.x - hero.x;
    const origDy1 = stl1.y - hero.y;
    const origDx3 = stl3.x - hero.x;
    const origDy3 = stl3.y - hero.y;

    // 6 thematic zones with 3 cards each
    const cards: Card[] = [thesis, asker, hero, stl1, stl2, stl3];
    const wires: Wire[] = [
      makeWire("w1", stl1.id, hero.id, "context"),
      makeWire("w2", stl2.id, hero.id, "context"),
      makeWire("w3", stl3.id, hero.id, "context"),
    ];
    const slots = ["northwest", "northeast", "west", "east", "southwest", "southeast"] as const;
    const zones = [
      { title: "PROJECT FREEAIR", color: "#0284c7", slot: "north" as const, topology: "preserve" as const, cardIds: [hero.id, stl1.id, stl2.id, stl3.id] },
      ...slots.map((slot, idx) => {
        const ids: string[] = [];
        for (let k = 0; k < 4; k++) {
          const id = `c_z${idx}_${k}`;
          ids.push(id);
          cards.push(makeCard(id, k % 2 === 0 ? `Device ${idx}-${k}` : `/browser https://example${idx}${k}.org`, { x: 0, y: idx * 1500 + k * 200, w: k % 2 === 0 ? 460 : 920, h: k % 2 === 0 ? 140 : 580, author: "agent:ai" }));
          if (k % 2 === 1) wires.push(makeWire(`wz_${idx}_${k}`, id, `c_z${idx}_${k - 1}`, "context"));
        }
        return { title: `ZONE ${idx + 1}`, color: "#1d4ed8", slot, topology: "pods" as const, cardIds: ids };
      }),
    ];

    const doc = makeDoc(cards, [], wires);
    applyArchipelagoLayout(doc, { center: [thesis.id], zones }, asker.id, "agent:antigravity");

    // 1. Human radial constellation offsets preserved verbatim!
    assert.equal(stl1.x - hero.x, origDx1, "preserved STL1 dx");
    assert.equal(stl1.y - hero.y, origDy1, "preserved STL1 dy");
    assert.equal(stl3.x - hero.x, origDx3, "preserved STL3 dx");
    assert.equal(stl3.y - hero.y, origDy3, "preserved STL3 dy");

    // 2. Overall 2D aspect ratio is widescreen (not a vertical strip!)
    const xs = doc.cards.map((c) => c.x);
    const rxs = doc.cards.map((c) => c.x + estimateVisualCardSize(c).w);
    const ys = doc.cards.map((c) => c.y);
    const bys = doc.cards.map((c) => c.y + estimateVisualCardSize(c).h);
    const spanW = Math.max(...rxs) - Math.min(...xs);
    const spanH = Math.max(...bys) - Math.min(...ys);
    const aspect = spanW / spanH;
    assert.ok(aspect >= 1.1, `expected widescreen 2D archipelago aspect >= 1.1, got ${aspect.toFixed(2)} (${spanW}x${spanH})`);

    // 3. Zero overlaps among placed cards
    for (let i = 0; i < doc.cards.length; i++) {
      const a = doc.cards[i]!;
      const sa = estimateVisualCardSize(a);
      for (let j = i + 1; j < doc.cards.length; j++) {
        const b = doc.cards[j]!;
        const sb = estimateVisualCardSize(b);
        const ox = Math.min(a.x + sa.w, b.x + sb.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + sa.h, b.y + sb.h) - Math.max(a.y, b.y);
        assert.ok(!(ox > 4 && oy > 4), `cards ${a.id} and ${b.id} overlap by ${ox}x${oy}`);
      }
    }
  });

  it("rebalanceVerticalStripTo2D folds a tall 7-band 1D vertical tower into a balanced 2D widescreen grid", () => {
    const cards: Card[] = [makeCard("c_crown", "Main Thesis", { x: 0, y: -2000, w: 1200, h: 200 })];
    for (let b = 0; b < 6; b++) {
      const baseY = b * 1800;
      cards.push(
        makeCard(`b${b}_h`, `SECTION ${b}`, { x: 0, y: baseY, w: 900, h: 100 }),
        makeCard(`b${b}_c1`, `Card ${b}-1`, { x: 0, y: baseY + 180, w: 900, h: 580 }),
        makeCard(`b${b}_c2`, `Card ${b}-2`, { x: 1000, y: baseY + 180, w: 900, h: 580 }),
      );
    }
    const doc = makeDoc(cards);
    const changed = rebalanceVerticalStripTo2D(doc);
    assert.equal(changed, true);

    const xs = doc.cards.map((c) => c.x);
    const rxs = doc.cards.map((c) => c.x + estimateVisualCardSize(c).w);
    const ys = doc.cards.map((c) => c.y);
    const bys = doc.cards.map((c) => c.y + estimateVisualCardSize(c).h);
    const spanW = Math.max(...rxs) - Math.min(...xs);
    const spanH = Math.max(...bys) - Math.min(...ys);
    assert.ok(spanW / spanH >= 1.15, `expected widescreen after rebalance, got ${(spanW / spanH).toFixed(2)} (${spanW}x${spanH})`);
    // Verify internal band relative offset kept intact
    const h3 = doc.cards.find((c) => c.id === "b3_h")!;
    const c32 = doc.cards.find((c) => c.id === "b3_c2")!;
    assert.equal(c32.x - h3.x, 1000);
    assert.equal(c32.y - h3.y, 180);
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

  it("addsOf emits >60 card moves (84) without truncating at 60 and captures selfMove for prompt card", () => {
    const prompt = makeCard("c_ask", "/agy organize all", { x: -400, y: 8000 });
    const beforeCards: Card[] = [prompt];
    const afterCards: Card[] = [{ ...prompt, x: -250, y: 160, boxId: null }];
    for (let i = 0; i < 84; i++) {
      const c = makeCard(`c_m${i}`, `Item ${i}`, { x: 0, y: i * 140 });
      beforeCards.push(c);
      afterCards.push({ ...c, x: 100 + (i % 6) * 450, y: Math.floor(i / 6) * 260 });
    }
    const adds = addsOf(makeDoc(beforeCards), makeDoc(afterCards), undefined, true, prompt.id);
    assert.equal(adds.moves?.length, 84, "all 84 moved cards preserved beyond 60");
    assert.deepEqual(adds.selfMove, { x: -250, y: 160, boxId: null }, "prompt card reposition captured as selfMove");
  });

  it("applyArchipelagoLayout preserves human radial constellations even on topology=constellation, fuses human pill+photo pairs, auto-widens banners, and unclips display center cards", () => {
    const thesis = makeCard(
      "c_thesis",
      "This is the one amazing part of AI that nobody is really talking about much yet, the ability to advance medical technology for lower income populations",
      {
        x: 0,
        y: 0,
        w: 1600,
        h: 523,
        meta: { textStyle: { size: 92, bg: "solid" }, userResized: true, userResizedH: true, measuredH: 523 },
      },
    );
    const asker = makeCard("c_ask", "/agy organize", { x: 0, y: 4000 });
    // Human radial constellation
    const hub = makeCard("c_hub", "Nebulizer", { x: 826, y: -393, w: 491, h: 653 });
    const s1 = makeCard("c_s1", "**Body.STL**\n[[file:assets/1111111111-body.stl]]", { x: 735, y: 488, w: 272, h: 134, meta: { attachments: [{ assetId: "1111111111-body.stl", name: "Body.STL", mimeType: "model/stl", sizeBytes: 100, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] } });
    const s2 = makeCard("c_s2", "**Ring.STL**\n[[file:assets/2222222222-ring.stl]]", { x: 1203, y: 320, w: 272, h: 134, meta: { attachments: [{ assetId: "2222222222-ring.stl", name: "Ring.STL", mimeType: "model/stl", sizeBytes: 100, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] } });
    const s3 = makeCard("c_s3", "**Inlet.STL**\n[[file:assets/3333333333-inlet.stl]]", { x: 546, y: 779, w: 272, h: 134, meta: { attachments: [{ assetId: "3333333333-inlet.stl", name: "Inlet.STL", mimeType: "model/stl", sizeBytes: 100, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] } });
    const origDx1 = s1.x - hub.x;
    const origDy1 = s1.y - hub.y;

    // Human Glia pill + photo wired to AI STL pod
    const gliaPill = makeCard("c_gpill", "https://github.com/Gliax", { x: -1346, y: 577, w: 273, h: 139, meta: { textStyle: { size: 52, bg: "solid", color: "#2563eb" } } });
    const gliaPhoto = makeCard("c_gphoto", "**image.png**\n[[file:assets/4444444444-glia.png]]", { x: -1540, y: 720, w: 920, h: 530, meta: { attachments: [{ assetId: "4444444444-glia.png", name: "image.png", mimeType: "image/png", sizeBytes: 1000, kind: "image", createdAt: "2027-01-01T00:00:00Z" }] } });
    const gliaAi = makeCard("c_gai", "**More from Glia**", { x: 0, y: 2000, w: 460, h: 140, author: "agent:ai" });
    const gliaStl1 = makeCard("c_gstl1", "[[file:assets/5555555555-a.stl]]", { x: 0, y: 2200, w: 300, h: 250, author: "agent:ai", meta: { attachments: [{ assetId: "5555555555-a.stl", name: "a.stl", mimeType: "model/stl", sizeBytes: 100, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] } });
    const gliaStl2 = makeCard("c_gstl2", "[[file:assets/6666666666-b.stl]]", { x: 0, y: 2500, w: 300, h: 250, author: "agent:ai", meta: { attachments: [{ assetId: "6666666666-b.stl", name: "b.stl", mimeType: "model/stl", sizeBytes: 100, kind: "model3d", createdAt: "2027-01-01T00:00:00Z" }] } });

    // Reused narrow 900px banner that previously wrapped onto 2 lines
    const narrowBanner = makeCard("c_banner", "RESPIRATORY & NEONATAL CARE", { x: 0, y: 1000, w: 900, h: 98, author: "agent:ai", meta: { textStyle: { size: 56, weight: "bold", bg: "solid", fill: "#0f766e", color: "#ffffff" } } });
    // Stale unassigned AI banner from a prior run that should be pruned instead of duplicated inside an island
    const staleAiBanner = makeCard("c_stale_banner", "OLD DUPLICATE SECTION", { x: 0, y: 1800, w: 900, h: 98, author: "agent:ai", meta: { textStyle: { size: 56, weight: "bold", bg: "solid", fill: "#7c3aed", color: "#ffffff" } } });
    const respNote = makeCard("c_rnote", "**Open emergency ventilators**", { x: 0, y: 1200, w: 460, h: 120, author: "agent:ai" });

    const doc = makeDoc(
      [thesis, asker, hub, s1, s2, s3, gliaPill, gliaPhoto, gliaAi, gliaStl1, gliaStl2, narrowBanner, staleAiBanner, respNote],
      [],
      [
        makeWire("w1", s1.id, hub.id, "context"),
        makeWire("w2", s2.id, hub.id, "context"),
        makeWire("w3", s3.id, hub.id, "context"),
        makeWire("wg1", gliaPill.id, gliaPhoto.id, "context"),
        makeWire("wg2", gliaPill.id, gliaAi.id, "context"),
        makeWire("wg3", gliaAi.id, gliaStl1.id, "context"),
        makeWire("wg4", gliaAi.id, gliaStl2.id, "context"),
      ],
    );

    applyArchipelagoLayout(
      doc,
      {
        center: [thesis.id],
        zones: [
          { title: "PROJECT FREEAIR", color: "#0284c7", slot: "north", topology: "constellation", cardIds: [hub.id, s1.id, s2.id, s3.id] },
          { headerCardId: narrowBanner.id, slot: "east", topology: "pods", cardIds: [respNote.id] },
          { title: "CLINICAL TOOLS", color: "#7c3aed", slot: "southwest", topology: "pods", cardIds: [gliaPill.id, gliaPhoto.id, gliaAi.id, gliaStl1.id, gliaStl2.id] },
        ],
      },
      asker.id,
      "agent:antigravity",
    );

    // 1. Human FreeAir radial constellation preserved even though AI passed topology="constellation"
    assert.equal(s1.x - hub.x, origDx1, "human radial constellation preserved despite topology=constellation");
    assert.equal(s1.y - hub.y, origDy1, "human radial constellation preserved despite topology=constellation");

    // 2. Human Glia pill stays directly above Glia photo (not split apart by AI STLs)
    const pillSz = estimateVisualCardSize(gliaPill);
    const vGap = gliaPhoto.y - (gliaPill.y + pillSz.h);
    assert.ok(vGap >= 16 && vGap <= 48, `Glia pill must stay directly above Glia photo, got vGap=${vGap}`);

    // 3. Reused banner widened for single-line rendering and stands clear above respNote
    assert.ok(narrowBanner.w > 900, `reused banner should widen for 1-line title, got w=${narrowBanner.w}`);
    assert.ok(respNote.y >= narrowBanner.y + estimateVisualCardSize(narrowBanner).h + 20, "respNote clear of banner");

    // 4. Giant display center thesis card unclipped
    assert.ok(thesis.h > 523, `giant display thesis h should expand beyond clipped 523, got h=${thesis.h}`);
    assert.equal(thesis.meta?.userResizedH, undefined, "userResizedH cleared on expanded display thesis");

    // 5. Stale unassigned AI solid banner pruned cleanly, while user solid cards stay intact
    assert.equal(doc.cards.some((c) => c.id === staleAiBanner.id), false, "stale duplicate AI banner pruned");
    assert.equal(doc.cards.some((c) => c.id === gliaPill.id), true, "user-authored solid pill never pruned");
  });
});
