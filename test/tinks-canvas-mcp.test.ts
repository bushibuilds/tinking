import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { DEFAULT_AGENT_W, DEFAULT_CARD_W } from "../src/constants.js";
import {
  DispatchSupervisor,
  FieldStore,
  registerHarnessAdapter,
  unregisterHarnessAdapter,
  type HarnessRunParams,
} from "../src/engine/index.js";
import { buildClaudeMcpArgs } from "../src/engine/harnesses.js";
import { LOCAL_MACHINE } from "../src/engine/host.js";
import { unfurlUrl } from "../src/engine/media.js";
import { handleAppSync } from "../src/mcp/server.js";
import { scopeChip, scopeSentence } from "../src/ui/hints.js";
import {
  extractDirectPdfUrls,
  hasPdfMedia,
  hasVideoMedia,
  isFramelessImageTink,
  isFramelessMediaTink,
  isImageTink,
  isMediaTink,
  parseEmbedVideoUrl,
} from "../src/ui/render.js";
import {
  computeWireCurve,
  effectiveCardWidth,
  getPortAnchor,
  nearestPortSide,
} from "../src/ui/spatial-index.js";
import type { Card, FieldSyncDelta } from "../src/types.js";

function withTemp(
  fn: (store: FieldStore, supervisor: DispatchSupervisor, dir: string) => void | Promise<void>,
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-tinks-ux-"));
  const store = new FieldStore(dir);
  const supervisor = new DispatchSupervisor(store, { defaultCwd: dir });
  return Promise.resolve()
    .then(() => fn(store, supervisor, dir))
    .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

describe("Tinks UX, 4-side ports, frameless images, resizing, and AI Field mutation", () => {
  it("enables Tinking MCP tools & WebSearch for Claude AI Tinks while blocking recursive field_run", () => {
    const args = buildClaudeMcpArgs("/tmp/tinking-test-dir");
    const allowedIdx = args.indexOf("--allowedTools");
    assert.ok(allowedIdx >= 0, "expected --allowedTools flag");
    const allowed = args[allowedIdx + 1] ?? "";
    assert.ok(allowed.includes("mcp__tinking-run__field_batch"), allowed);
    assert.ok(allowed.includes("mcp__tinking-run__field_put_card"), allowed);
    assert.ok(allowed.includes("mcp__tinking-run__field_put_box"), allowed);
    assert.ok(allowed.includes("mcp__tinking-run__field_wire"), allowed);
    assert.ok(allowed.includes("mcp__tinking-run__field_add_link"), allowed);
    assert.ok(allowed.includes("WebSearch"), allowed);

    const disallowedIdx = args.indexOf("--disallowedTools");
    assert.ok(disallowedIdx >= 0, "expected --disallowedTools flag");
    const disallowed = args[disallowedIdx + 1] ?? "";
    assert.ok(!disallowed.includes("mcp__tinking__*"), "must not wildcard-block tinking MCP");
    // The run's own server (round 6: named so it cannot collide with an owner's "tinking"), and the owner's.
    assert.ok(disallowed.includes("mcp__tinking-run__field_run") && disallowed.includes("mcp__tinking__field_run"), disallowed);
    assert.ok(!allowed.includes("mcp__tinking__"), "an owner's own tinking server is not the run's");

    if (LOCAL_MACHINE) {
      const mcpIdx = args.indexOf("--mcp-config");
      assert.ok(mcpIdx >= 0, "expected --mcp-config on local machine");
      const parsed = JSON.parse(args[mcpIdx + 1]!) as {
        mcpServers: Record<string, { command: string; args: string[] }>;
      };
      const server = parsed.mcpServers["tinking-run"]!;
      assert.ok(server, "expected the run's tinking server in --mcp-config");
      assert.deepEqual(Object.keys(parsed.mcpServers), ["tinking-run"]);
      assert.ok(
        server.args.includes("--data-dir=/tmp/tinking-test-dir"),
        JSON.stringify(parsed),
      );
    }
  });

  it("preserves Tinks, Boxes, and Wires added by an AI Tink mid-run without supervisor clobbering", async () => {
    const calls: HarnessRunParams[] = [];
    let activeStore: FieldStore | null = null;
    registerHarnessAdapter({
      id: "mock-builder",
      aliases: [],
      name: "Mock Builder",
      available: true,
      defaultModel: "m1",
      models: [{ id: "m1", label: "M1" }],
      efforts: ["medium"],
      defaultEffort: "medium",
      run: async (p) => {
        calls.push(p);
        // Simulate MCP child process writing new Box + Tinks + Wire to the same Field mid-run!
        activeStore?.batch(p.fieldName, {
          author: "agent:claude-code",
          autoLayout: true,
          boxes: [{ id: "box_era1", title: "1801 · Slate Chalkboards" }],
          cards: [
            { id: "tink_pillans", text: "James Pillans hung a large slate in Edinburgh", boxId: "box_era1" },
            { id: "tink_martin", text: "1960s · Martin Heit discovered dry-erase film", boxId: "box_era1" },
          ],
          wires: [{ id: "w_era", fromId: "tink_pillans", toId: "tink_martin", kind: "flow" }],
        });
        return {
          output: "Added the History of a Whiteboard timeline to the Field.",
          sessionId: p.sessionId,
          durationMs: 12,
          costUsd: 0.01,
        };
      },
    });

    try {
      await withTemp(async (store, supervisor, dir) => {
        activeStore = store;
        await handleAppSync(
          store,
          {
            action: "put_card",
            field: "history-of-a-whiteboard",
            card: {
              id: "ai_builder",
              text: "/ai [harness=mock-builder] add the history of a whiteboard to my field",
            },
          },
          { cwd: dir, supervisor },
        );
        await supervisor.waitForIdle("history-of-a-whiteboard");

        assert.equal(calls.length, 1);
        assert.equal(calls[0]!.dataDir, dir);
        assert.ok(calls[0]!.prompt.includes("[Field Interaction Tools]"));
        assert.ok(calls[0]!.prompt.includes('field: "history-of-a-whiteboard"'));

        const doc = store.loadReadOnly("history-of-a-whiteboard");
        assert.equal(doc.boxes.length, 1);
        // What it built with tools, plus its reply laid beside it as one Tink with a line from the question.
        assert.equal(doc.cards.length, 4);
        assert.equal(doc.wires.length, 2);
        assert.equal(doc.cards.filter((c) => c.meta?.sourceStepId === "ai_builder").length, 1);
        const aiCard = doc.cards.find((c) => c.id === "ai_builder")!;
        assert.equal(aiCard.status, "ran");
        assert.equal(aiCard.w, DEFAULT_AGENT_W);
        assert.match(String(aiCard.lastOutput), /Added the History of a Whiteboard/);
      });
    } finally {
      unregisterHarnessAdapter("mock-builder");
    }
  });

  it("widens legacy 248px /ai Tinks to 500px unless userResized, and persists custom Tink resizing", async () => {
    const legacyAgent = { id: "c1", text: "/ai make a scene script", w: DEFAULT_CARD_W, h: 98 } as Card;
    assert.equal(effectiveCardWidth(legacyAgent, "agent"), DEFAULT_AGENT_W);

    const resizedAgent = {
      id: "c2",
      text: "/ai make a scene script",
      w: 220,
      h: 300,
      meta: { userResized: true, userResizedH: true },
    } as Card;
    assert.equal(effectiveCardWidth(resizedAgent, "agent"), 220);

    await withTemp(async (store) => {
      const created = store.putCard("resize-test", { id: "n1", text: "Plain Tink note" });
      assert.equal(created.w, DEFAULT_CARD_W);
      const rev = store.loadReadOnly("resize-test").revision ?? 0;
      const delta = (await handleAppSync(store, {
        action: "move_card",
        field: "resize-test",
        cardId: "n1",
        x: 120,
        y: 160,
        w: 380,
        h: 240,
        userResized: true,
        userResizedH: true,
        clientRevision: rev,
      })) as FieldSyncDelta;
      assert.equal(delta.delta, true);
      const after = store.loadReadOnly("resize-test").cards.find((c) => c.id === "n1")!;
      assert.equal(after.w, 380);
      assert.equal(after.h, 240);
      assert.equal(after.meta?.userResized, true);
      assert.equal(after.meta?.userResizedH, true);
    });
  });

  it("routes 4-side connector ports cleanly and swaps fromSide/toSide when reversing wires", async () => {
    const a = { x: 100, y: 100, w: 200, h: 100 };
    const b = { x: 100, y: 320, w: 200, h: 100 };
    assert.deepEqual(getPortAnchor(a, "top"), { x: 200, y: 100 });
    assert.deepEqual(getPortAnchor(a, "right"), { x: 300, y: 150 });
    assert.deepEqual(getPortAnchor(a, "bottom"), { x: 200, y: 200 });
    assert.deepEqual(getPortAnchor(a, "left"), { x: 100, y: 150 });
    assert.equal(nearestPortSide(b, 200, 315), "top");

    const explicitCurve = computeWireCurve(a, b, "flow", "left", "left");
    assert.deepEqual(explicitCurve.p0, { x: 100, y: 150 });
    assert.deepEqual(explicitCurve.p3, { x: 100, y: 370 });
    assert.ok(explicitCurve.p1.x < explicitCurve.p0.x, "exits leftward from left port");
    assert.ok(explicitCurve.p2.x < explicitCurve.p3.x, "enters from left into left port");

    await withTemp(async (store) => {
      store.putCard("sides", { id: "a", text: "Tink A" });
      store.putCard("sides", { id: "b", text: "Tink B" });
      const w = store.putWire("sides", {
        id: "w1",
        fromId: "a",
        toId: "b",
        kind: "flow",
        fromSide: "bottom",
        toSide: "top",
      });
      assert.equal(w.fromSide, "bottom");
      assert.equal(w.toSide, "top");
    });
  });

  it("defaults image Tinks to frameless board display with toggleable Tink frame", () => {
    const imgCard = {
      id: "img1",
      text: "[[file:assets/asset_123-demo.png]]",
      meta: {
        attachments: [
          { assetId: "asset_123", name: "demo.png", mimeType: "image/png", kind: "image", sizeBytes: 100 },
        ],
      },
    } as unknown as Card;
    assert.equal(isImageTink(imgCard, { kind: "idea" } as never), true);
    assert.equal(isFramelessImageTink(imgCard, { kind: "idea" } as never), true);

    const framedImgCard = {
      ...imgCard,
      meta: { ...imgCard.meta, imageCardMode: "card" as const },
    };
    assert.equal(isImageTink(framedImgCard, { kind: "idea" } as never), true);
    assert.equal(isFramelessImageTink(framedImgCard, { kind: "idea" } as never), false);

    const captionedImgCard = {
      ...imgCard,
      text: "[[file:assets/asset_123-demo.png]]\n1801 classroom blackboard note",
    };
    assert.equal(isImageTink(captionedImgCard, { kind: "idea" } as never), true);
    assert.equal(isFramelessImageTink(captionedImgCard, { kind: "idea" } as never), false);
    assert.equal(
      isFramelessImageTink(
        { ...captionedImgCard, meta: { ...imgCard.meta, imageCardMode: "frameless" } },
        { kind: "idea" } as never,
      ),
      true,
    );
  });

  it("unfurls text/html pages ending in .jpg (e.g. Wikipedia /wiki/File:foo.jpg) as webpages instead of corrupt image bytes", async () => {
    await withTemp(async (_store, _sup, dir) => {
      const png1x1 = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      );
      const mockFetch = (async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes("thumb.png")) {
          return new Response(png1x1, {
            status: 200,
            headers: { "content-type": "image/png" },
          });
        }
        return new Response(
          `<!doctype html><html><head><title>File:Classroom.jpg - Wikipedia</title><meta property="og:image" content="https://upload.wikimedia.org/thumb.png"></head><body></body></html>`,
          { status: 200, headers: { "content-type": "text/html; charset=UTF-8" } },
        );
      }) as typeof fetch;

      const link = await unfurlUrl(
        dir,
        "https://en.wikipedia.org/wiki/File:Classroom.jpg",
        mockFetch,
      );
      assert.equal(link.kind, "webpage");
      assert.equal(link.title, "File:Classroom.jpg - Wikipedia");
      assert.ok(link.previewAssetId?.endsWith("thumb.png"), String(link.previewAssetId));
    });
  });

  it("uses Tinks terminology and hides 4-side connector circles until connecting", () => {
    assert.equal(scopeChip({ mode: "field", count: 12 }), "Sees everything here (12 Tinks)");
    assert.equal(scopeChip({ mode: "wired", count: 1 }), "Sees 1 wired Tink");
    assert.equal(scopeSentence({ mode: "box", count: 3 }), "Sees the 3 Tinks in this box.");

    const html = fs.readFileSync(
      path.join(import.meta.dirname, "../../src/ui/template.html"),
      "utf8",
    );
    // The kinds Create offers start with Tink; More's first line counts Tinks, boxes and wires.
    const ui = (f: string) => fs.readFileSync(path.join(import.meta.dirname, "../../src/ui", f), "utf8");
    assert.ok(ui("phone-dock.ts").includes(`["tink", "Tink", "N"]`));
    assert.match(ui("app.ts"), /statsLine = `\$\{cardsText\} · .*box.* · .*wire/);
    assert.match(html, /\.fw-port\{[^}]*opacity:0;pointer-events:none/);
    for (const side of ["top", "right", "bottom", "left"]) {
      assert.ok(html.includes(`.fw-port.port-${side}`), `missing .port-${side}`);
    }
    // Single-port focus only: never flash all 4 ports on .connect-ready or .mode-wire!
    assert.ok(!html.includes(".connect-ready > .fw-port"), "must not flash all 4 ports on hover");
    assert.ok(!html.includes(".mode-wire .field-card > .fw-port"), "must not show all 4 ports globally");
    assert.ok(html.includes(".fw-port.is-port-focused"), "must support single focused port");
    assert.ok(html.includes(".fw-port.is-port-source"), "must highlight active source port");
    assert.ok(html.includes(".fw-port.is-snap-target"), "must highlight active snap target port");
  });

  it("hides Tink cards by default for dragged/uploaded images, GIFs, videos, and playable YouTube/Vimeo/Loom links", async () => {
    // 1. Embed URL parser for YouTube (watch, youtu.be, shorts), Vimeo, and Loom
    const ytWatch = parseEmbedVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.ok(ytWatch);
    assert.equal(ytWatch.provider, "youtube");
    assert.equal(ytWatch.videoId, "dQw4w9WgXcQ");
    assert.equal(ytWatch.isShort, false);
    assert.match(ytWatch.embedUrl, /youtube\.com\/embed\/dQw4w9WgXcQ/);
    assert.match(ytWatch.posterUrl ?? "", /ytimg\.com\/vi\/dQw4w9WgXcQ\/hqdefault\.jpg/);

    const ytShort = parseEmbedVideoUrl("https://www.youtube.com/shorts/abc123XYZ_-");
    assert.ok(ytShort);
    assert.equal(ytShort.isShort, true);

    const ytBe = parseEmbedVideoUrl("https://youtu.be/dQw4w9WgXcQ?t=12");
    assert.ok(ytBe);
    assert.equal(ytBe.videoId, "dQw4w9WgXcQ");

    const vimeo = parseEmbedVideoUrl("https://vimeo.com/76979871");
    assert.ok(vimeo);
    assert.equal(vimeo.provider, "vimeo");
    assert.match(vimeo.embedUrl, /player\.vimeo\.com\/video\/76979871/);

    const loom = parseEmbedVideoUrl("https://www.loom.com/share/1234567890abcdef1234567890abcdef");
    assert.ok(loom);
    assert.equal(loom.provider, "loom");

    // 2. Dragged/uploaded image, GIF, and video via store.uploadAsset default to frameless!
    await withTemp(async (store, _sup, dir) => {
      const pngBuf = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      );
      const gifBuf = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "binary");
      const mp4Buf = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);

      const { card: draggedImg } = store.uploadAsset("media-defaults", {
        filename: "dragged-photo.png",
        mimeType: "image/png",
        buffer: pngBuf,
      });
      const { card: draggedGif } = store.uploadAsset("media-defaults", {
        filename: "party-loop.gif",
        mimeType: "image/gif",
        buffer: gifBuf,
      });
      const { card: draggedVid } = store.uploadAsset("media-defaults", {
        filename: "demo-clip.mp4",
        mimeType: "video/mp4",
        buffer: mp4Buf,
      });

      assert.equal(isMediaTink(draggedImg, { kind: "idea" } as never), true);
      assert.equal(isFramelessMediaTink(draggedImg, { kind: "idea" } as never), true);
      assert.equal(isMediaTink(draggedGif, { kind: "idea" } as never), true);
      assert.equal(isFramelessMediaTink(draggedGif, { kind: "idea" } as never), true);
      assert.equal(isMediaTink(draggedVid, { kind: "idea" } as never), true);
      assert.equal(hasVideoMedia(draggedVid), true);
      assert.equal(isFramelessMediaTink(draggedVid, { kind: "idea" } as never), true);
      assert.equal(effectiveCardWidth(draggedVid, "idea"), 384);

      // 3. YouTube link unfurled via store.addLink defaults to frameless playable video!
      const mockYtFetch = (async () =>
        new Response(
          `<!doctype html><html><head><meta property="og:title" content="Spatial Demo"></head><body></body></html>`,
          { status: 200, headers: { "content-type": "text/html; charset=utf-8" } },
        )) as typeof fetch;

      const { card: ytCard } = await store.addLink("media-defaults", {
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        customFetch: mockYtFetch,
      });
      assert.equal(isMediaTink(ytCard, { kind: "idea" } as never), true);
      assert.equal(hasVideoMedia(ytCard), true);
      assert.equal(isFramelessMediaTink(ytCard, { kind: "idea" } as never), true);
      assert.equal(effectiveCardWidth(ytCard, "idea"), 384);

      // 4. PDFs (dragged in OR linked via hyperlink) unfurl as inline viewable PDFs
      const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "utf8");
      const { card: draggedPdf } = store.uploadAsset("media-defaults", {
        filename: "architecture.pdf",
        mimeType: "application/pdf",
        buffer: pdfBytes,
      });
      assert.equal(hasPdfMedia(draggedPdf), true);
      assert.equal(isFramelessMediaTink(draggedPdf, { kind: "idea" } as never), false);
      assert.equal(effectiveCardWidth(draggedPdf, "idea"), 420);

      const mockPdfFetch = (async () =>
        new Response(pdfBytes, {
          status: 200,
          headers: { "content-type": "application/pdf" },
        })) as typeof fetch;
      const pdfUnfurl = await unfurlUrl(dir, "https://example.org/papers/whiteboard-history.pdf", mockPdfFetch);
      assert.equal(pdfUnfurl.kind, "pdf");
      assert.equal(pdfUnfurl.mimeType, "application/pdf");
      assert.ok(pdfUnfurl.previewAssetId?.endsWith(".pdf"), String(pdfUnfurl.previewAssetId));

      const inlinePdfs = extractDirectPdfUrls("Read [Spec](https://example.org/spec.pdf) and https://example.org/guide.pdf?v=2");
      assert.equal(inlinePdfs.length, 2);
      assert.equal(inlinePdfs[0]!.label, "Spec");
      assert.equal(inlinePdfs[1]!.url, "https://example.org/guide.pdf?v=2");

      // 5. Markdown (.md) files retain full multi-KB text excerpts and scale via flex CSS when resized
      const longMd = `# Architecture Spec\n\n` + Array.from({ length: 120 }, (_, i) => `- Section ${i + 1}: Spatial Tink scaling behavior`).join("\n");
      const { card: mdCard, asset: mdAsset } = store.uploadAsset("media-defaults", {
        filename: "SPEC.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(longMd, "utf8"),
      });
      assert.ok((mdAsset.textExcerpt?.length ?? 0) > 4500, "expected full >4.5KB markdown excerpt preserved");
      assert.equal(effectiveCardWidth(mdCard, "idea"), 340);

      const html = fs.readFileSync(
        path.join(import.meta.dirname, "../../src/ui/template.html"),
        "utf8",
      );
      assert.ok(html.includes(".field-card.user-resized-h .fw-doc-excerpt{flex:1"), "MD excerpt must flex-grow on card resize");
      assert.ok(html.includes(".field-card.user-resized-h .fw-pdf-pages{flex:1"), "PDF page strip must flex-grow on card resize");
      assert.ok(!html.includes(".fw-pdf-frame"), "must not mount native PDF iframe inside CSS-scaled #world");
      assert.ok(html.includes(".fw-video-grip-bar{"), "playing videos must include full-width top drag grip bar");
    });
  });
});
