import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { compileSubgraph, FieldStore, filterCommands, matchCommand, parseCard, readAssetBuffer, unfurlUrl } from "../src/engine/index.js";
import { videoNet } from "../src/engine/media.js";
import {
  buildCitationStrings,
  extractReadableArticleText,
  isEmbedAudioUrl,
  mp4Variants,
  parseMapUrl,
  tryUnfurlSpecialUrl,
} from "../src/engine/unfurl-special.js";
import {
  buildAppleNoteCardText,
  htmlToAppleNoteMarkdown,
  parseIcloudNoteUrl,
} from "../src/engine/apple-notes-format.js";
import { effectiveCardWidth } from "../src/ui/spatial-index.js";
import { handleAppSync } from "../src/mcp/sync.js";
import { computeAudioWaveform, convertSpreadsheetPasteToDataText } from "../src/ui/rich-cards.js";
import { buildTinkMascotGlb, parseGlbMeshes } from "../src/ui/glb-viewer.js";
import {
  extractFieldPortalTargets,
  fieldStrokeToSvgPath,
  highlightCodeHtml,
  isPureFieldPortalText,
  strokeHitsPoint,
} from "../src/ui/wave2-cards.js";
import {
  buildAudioEmbedSrc,
  extractOfficePagesFromZip,
  latexToMathMl,
  parseClientMapUrl,
} from "../src/ui/wave3-cards.js";
import { formatInlineMarkdown, has3dModelMedia, isFramelessMediaTink, renderChatMarkdown } from "../src/ui/render.js";

function withTempStore(fn: (store: FieldStore, dir: string) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-rich-v08-"));
  const store = new FieldStore(dir);
  return Promise.resolve()
    .then(() => fn(store, dir))
    .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

/** Builds a minimal valid ZIP archive in memory using Node's built-in deflateRawSync for OOXML tests. */
function buildTestZip(files: Record<string, string>): ArrayBuffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let localOffset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, "utf8");
    const rawBuf = Buffer.from(content, "utf8");
    const compBuf = deflateRawSync(rawBuf);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8); // deflate
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lh, nameBuf, compBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(localOffset, 42);
    cdParts.push(cd, nameBuf);

    localOffset += lh.length + nameBuf.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  const count = Object.keys(files).length;
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);

  const full = Buffer.concat([...localParts, cdBuf, eocd]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

describe("Wave 1: Voice notes, Social posts, Citations, PDF quotes, and CSV/Spreadsheet Tables", () => {
  it("stores voice notes with waveform + AI-readable transcript and marks wired AI STALE on transcript edit", async () => {
    await withTempStore(async (store) => {
      const sampleBytes = Buffer.from("RIFF____WAVEfmt fake-audio-payload-for-waveform");
      const wf = await computeAudioWaveform(
        sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength),
        44,
      );
      assert.equal(wf.waveform.length, 44);
      assert.ok(wf.waveform.every((v) => v >= 0.1 && v <= 1));

      const { card: voiceCard } = store.uploadAsset("main", {
        filename: "voice-note.webm",
        mimeType: "audio/webm",
        buffer: sampleBytes,
        transcript: "We should price the pro tier at nineteen dollars a month.",
        waveform: wf.waveform,
        durationSec: 4.2,
        author: "user",
      });
      assert.equal(voiceCard.meta?.attachments?.[0]?.kind, "audio");
      assert.equal(voiceCard.meta?.attachments?.[0]?.durationSec, 4.2);

      const aiCard = store.putCard("main", {
        text: "/ai Summarize the voice note",
        author: "user",
      });
      store.putWire("main", { fromId: voiceCard.id, toId: aiCard.id, kind: "flow", author: "user" });

      const step1 = compileSubgraph(store.loadReadOnly("main"), aiCard.id, undefined);
      assert.ok(step1.promptEnvelope.includes("nineteen dollars a month"));

      // Simulate completed AI run, then edit audioTranscript -> AI card must go STALE and see new transcript
      const d = store.load("main");
      const ai = d.cards.find((c) => c.id === aiCard.id)!;
      ai.status = "ran";
      ai.lastOutput = "Old summary";
      store.save(d, false);

      store.putCard("main", {
        id: voiceCard.id,
        text: voiceCard.text,
        meta: { audioTranscript: "Correction: twenty-four dollars a month with annual discount." },
        author: "user",
      });
      const afterDoc = store.loadReadOnly("main");
      assert.equal(afterDoc.cards.find((c) => c.id === aiCard.id)?.status, "stale");
      const step2 = compileSubgraph(afterDoc, aiCard.id, undefined);
      assert.ok(step2.promptEnvelope.includes("twenty-four dollars a month"));
    });
  });

  it("drops .csv/.tsv files directly as evaluated /data Tinks ready to wire into /compute", async () => {
    await withTempStore(async (store, dir) => {
      const csv = Buffer.from("plan,seats,mrr\nStarter,12,240\nTeam,8,640\nEnterprise,3,1500\n", "utf8");
      const { card: dataCard } = store.uploadAsset("main", {
        filename: "revenue.csv",
        mimeType: "text/csv",
        buffer: csv,
        author: "user",
      });
      assert.match(dataCard.text, /^\/data\n/);
      assert.equal(dataCard.status, "ran");
      assert.ok(Array.isArray(dataCard.lastOutput));
      assert.equal((dataCard.lastOutput as unknown[]).length, 3);

      const sumCard = store.putCard("main", {
        text: "/compute sum mrr",
        author: "user",
      });
      store.putWire("main", { fromId: dataCard.id, toId: sumCard.id, kind: "flow", author: "user" });
      await store.run("main", { cwd: dir });
      const ranSum = store.loadReadOnly("main").cards.find((c) => c.id === sumCard.id)!;
      assert.equal(ranSum.status, "ran");
      assert.equal(ranSum.lastOutput, 2380);
    });
  });

  it("converts pasted TSV and multi-row CSV into /data Tinks while ignoring prose and URLs", () => {
    assert.equal(
      convertSpreadsheetPasteToDataText("item\tcost\nServer\t40\nDomain\t12", ""),
      "/data\nitem\tcost\nServer\t40\nDomain\t12",
    );
    assert.equal(
      convertSpreadsheetPasteToDataText("", "month,users,churn\nJan,120,3\nFeb,155,2"),
      "/data\nmonth,users,churn\nJan,120,3\nFeb,155,2",
    );
    assert.equal(convertSpreadsheetPasteToDataText("", "Hello world, how are you?\nFine, thanks!"), null);
    assert.equal(convertSpreadsheetPasteToDataText("", "https://example.com/a,b"), null);
  });

  it("formats academic citations, social posts, GitHub snippets, and readable article text into AI prompts", async () => {
    const cites = buildCitationStrings({
      source: "arxiv",
      identifier: "arXiv:1706.03762",
      title: "Attention Is All You Need",
      authors: ["Ashish Vaswani", "Noam Shazeer"],
      year: "2017",
      venue: "NeurIPS",
      url: "https://arxiv.org/abs/1706.03762",
    });
    assert.match(cites.apa, /Attention Is All You Need/);
    assert.match(cites.bibtex, /@article\{vaswani2017/);

    const readable = extractReadableArticleText(
      `<html><body><nav>Home | Login</nav><article><h1>Spatial Thinking</h1><p>Plain-text cards on an infinite field help people reason across complex systems.</p></article></body></html>`,
      (s) => s,
    );
    assert.ok(readable?.includes("## Spatial Thinking"));
    assert.ok(readable?.includes("infinite field"));
    assert.ok(!readable?.includes("Login"));

    await withTempStore((store) => {
      const refCard = store.putCard("main", {
        text: "https://arxiv.org/abs/1706.03762",
        meta: {
          unfurls: {
            "https://arxiv.org/abs/1706.03762": {
              url: "https://arxiv.org/abs/1706.03762",
              domain: "arxiv.org",
              kind: "citation",
              title: "Attention Is All You Need",
              citation: {
                source: "arxiv",
                identifier: "arXiv:1706.03762",
                title: "Attention Is All You Need",
                authors: ["Ashish Vaswani"],
                year: "2017",
                abstract: "The dominant sequence transduction models are based on complex recurrent networks.",
                apa: cites.apa,
                bibtex: cites.bibtex,
              },
              fetchedAt: new Date().toISOString(),
            },
          },
          pdfQuote: {
            sourceCardId: "card_pdf1",
            pdfTitle: "transformer.pdf",
            page: 3,
          },
        },
        author: "user",
      });
      const ai = store.putCard("main", { text: "/ai Explain the architecture", author: "user" });
      store.putWire("main", { fromId: refCard.id, toId: ai.id, kind: "flow", author: "user" });
      const compiled = compileSubgraph(store.loadReadOnly("main"), ai.id, undefined);
      assert.ok(compiled.promptEnvelope.includes("sequence transduction models"));
      assert.equal(store.loadReadOnly("main").cards.find((c) => c.id === refCard.id)?.meta?.pdfQuote?.page, 3);
    });
  });
});

describe("Wave 2: 3D .glb Models, Freehand Sketch, Field Portals, and Code Syntax Highlighting", () => {
  it("builds Tink's procedural 3D .glb binary and parses normalized WebGL2 triangle meshes", () => {
    const glb = buildTinkMascotGlb();
    assert.equal(new DataView(glb.buffer).getUint32(0, true), 0x46546c67);
    const prims = parseGlbMeshes(glb.slice().buffer as ArrayBuffer);
    assert.equal(prims.length, 1);
    assert.ok(prims[0]!.vertexCount > 600);
    assert.ok(prims[0]!.colors !== null);
  });

  it("peeks another Field for [[field:...]] doorway portal cards and persists sketch strokes", async () => {
    assert.deepEqual(extractFieldPortalTargets("Open [[field:roadmap]] and [[field:design-2]]"), [
      "roadmap",
      "design-2",
    ]);
    assert.equal(isPureFieldPortalText("  [[field:tinking-of-ideas]]  "), true);
    assert.equal(isPureFieldPortalText("Note above\n[[field:tinking-of-ideas]]"), false);

    await withTempStore(async (store, dir) => {
      store.putBox("roadmap", { title: "Q4", x: 20, y: 20, w: 400, h: 280 });
      const c1 = store.putCard("roadmap", { text: "Ship v0.8", x: 50, y: 60, color: "sage" });
      const c2 = store.putCard("roadmap", { text: "Record demo", x: 340, y: 60, color: "butter" });
      store.putWire("roadmap", { fromId: c1.id, toId: c2.id, kind: "flow" });

      const peek = (await handleAppSync(
        store,
        { action: "peek_field", field: "main", to: "roadmap" },
        { cwd: dir },
      )) as unknown as { exists: boolean; cardCount: number; boxCount: number; wireCount: number; miniNodes: unknown[] };
      assert.equal(peek.exists, true);
      assert.equal(peek.cardCount, 2);
      assert.equal(peek.boxCount, 1);
      assert.equal(peek.wireCount, 1);
      assert.equal(peek.miniNodes.length, 3);

      const s1 = store.putStroke("main", { id: "ink_1", c: "#2563eb", w: 4.5, pts: [10, 12, 40, 55, 90, 60] });
      const s2 = store.putStroke("main", { id: "ink_2", c: "#d97706", w: 2.5, pts: [120, 100, 180, 140] });
      assert.equal(store.loadReadOnly("main").strokes?.length, 2);
      assert.match(fieldStrokeToSvgPath(s1.pts), /^M10 12Q/);
      assert.equal(strokeHitsPoint(s1, 41, 54, 6), true);
      assert.equal(strokeHitsPoint(s2, 10, 12, 6), false);

      // Erase one stroke and verify Undo restores it!
      store.deleteStrokes("main", ["ink_1"]);
      assert.equal(store.loadReadOnly("main").strokes?.length, 1);
      store.undo("main");
      assert.equal(store.loadReadOnly("main").strokes?.length, 2);

      // Clear all strokes and verify Undo restores them!
      store.clearStrokes("main");
      assert.equal(store.loadReadOnly("main").strokes, undefined);
      store.undo("main");
      assert.equal(store.loadReadOnly("main").strokes?.length, 2);

      // Several strokes changed at once (a selection moved, grown or recoloured) are one change, one Undo; a group mark is kept.
      store.putStrokes("main", [
        { id: "ink_1", c: "#dc2626", w: 4.5, pts: [20, 22, 50, 65, 100, 70], g: "g_one" },
        { id: "ink_2", c: "#dc2626", w: 2.5, pts: [130, 110, 190, 150], g: "g_one" },
      ]);
      const moved = store.loadReadOnly("main").strokes ?? [];
      assert.deepEqual(moved.map((x) => [x.id, x.c, x.g, x.pts[0]]), [["ink_1", "#dc2626", "g_one", 20], ["ink_2", "#dc2626", "g_one", 130]]);
      store.undo("main");
      assert.deepEqual((store.loadReadOnly("main").strokes ?? []).map((x) => [x.c, x.g]), [["#2563eb", undefined], ["#d97706", undefined]]);
      assert.throws(() => store.putStrokes("main", []), /1 to 400/);
    });
  });

  it("highlights code syntax while escaping HTML injection", () => {
    const html = highlightCodeHtml(`const x = "<script>alert(1)</script>"; // note`, "ts");
    assert.ok(html.includes('<span class="tok-kw">const</span>'));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(!html.includes("<script>"));
  });
});

describe("Wave 3: LaTeX MathML, Music/Podcasts, OOXML Slide/Doc Strips, and Maps", () => {
  it("converts inline and display LaTeX to native <math> MathML without corrupting currency or backticks", () => {
    const math = latexToMathMl(String.raw`\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`, true);
    assert.ok(math.includes("<math"));
    assert.ok(math.includes("<mfrac>"));
    assert.ok(math.includes("<msqrt>"));
    assert.ok(math.includes("±"));

    const inline = formatInlineMarkdown("Energy is $E = mc^2$, budget is $120 to $250, path is `$HOME/bin`.");
    assert.ok(inline.includes("<math"), "E = mc^2 rendered as MathML");
    assert.ok(inline.includes("budget is $120 to $250"), "currency prose untouched");
    assert.ok(inline.includes("$HOME/bin</code>"), "backtick code untouched");

    const md = renderChatMarkdown("Euler:\n\n$$e^{i\\pi} + 1 = 0$$");
    assert.ok(md.includes('display="block"'));
    assert.ok(md.includes("π"));
  });

  it("parses Spotify/SoundCloud/Apple Podcasts embeds and OpenStreetMap/Google/Apple Maps URLs", () => {
    assert.equal(isEmbedAudioUrl("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"), true);
    const sp = buildAudioEmbedSrc("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT");
    assert.equal(sp?.provider, "Spotify");
    assert.match(sp?.embedSrc ?? "", /\/embed\/track\/4cOdK2wGLETKBW3PvgPWqT/);

    const m1 = parseMapUrl("https://www.openstreetmap.org/#map=15/38.7223/-9.1393");
    assert.equal(m1?.lat, 38.7223);
    assert.equal(m1?.lon, -9.1393);

    const m2 = parseClientMapUrl("https://www.google.com/maps/place/Lisbon/@38.7223,-9.1393,13z");
    assert.equal(m2?.label, "Lisbon");
    assert.equal(m2?.lat, 38.7223);
  });

  it("extracts slides from .pptx and pages from .docx ZIP archives with zero dependencies", async () => {
    const pptxBuf = buildTestZip({
      "ppt/slides/slide1.xml": `<p:sld><a:p><a:r><a:t>Tinking Roadmap</a:t></a:r></a:p><a:p><a:r><a:t>Zero dependencies</a:t></a:r></a:p></p:sld>`,
      "ppt/slides/slide2.xml": `<p:sld><a:p><a:r><a:t>Spatial Runtime</a:t></a:r></a:p><a:p><a:r><a:t>Deterministic &amp; Agentic</a:t></a:r></a:p></p:sld>`,
    });
    const slides = await extractOfficePagesFromZip(pptxBuf, "deck.pptx");
    assert.equal(slides.length, 2);
    assert.equal(slides[0]?.title, "Tinking Roadmap");
    assert.deepEqual(slides[0]?.lines, ["Zero dependencies"]);
    assert.deepEqual(slides[1]?.lines, ["Deterministic & Agentic"]);

    const docxBuf = buildTestZip({
      "word/document.xml": `<w:document><w:body><w:p><w:r><w:t>Hello from a Word document.</w:t></w:r></w:p><w:p><w:r><w:t>Rendered as a page strip on the Field.</w:t></w:r></w:p></w:body></w:document>`,
    });
    const docPages = await extractOfficePagesFromZip(docxBuf, "notes.docx");
    assert.equal(docPages.length, 1);
    assert.equal(docPages[0]?.lines.length, 2);
  });
});

describe("Slash commands for all 14 new v0.8 Tinks", () => {
  it("registers all 14 new Tink slash commands in the slash menu and parser without dispatching rich cards as AI runs", () => {
    const primaryNames = filterCommands("").map((c) => c.name);
    for (const cmd of [
      "table",
      "portal",
      "notes",
      "voice",
      "sketch",
      "3d",
      "cite",
      "pdf",
      "code",
      "math",
      "map",
      "social",
      "music",
      "slides",
      "web",
    ]) {
      assert.ok(primaryNames.includes(cmd), `/${cmd} should appear in primary slash menu`);
      const matched = matchCommand(`/${cmd} test`);
      assert.equal(matched?.command?.name, cmd);
    }

    // /table and /csv evaluate as first-class runnable data tables
    const tbl = parseCard("/table\nteam,mrr\nLab,1120");
    assert.equal(tbl.kind, "data");
    assert.equal(tbl.isActionable, true);
    assert.equal(parseCard("/csv\na,b\n1,2").kind, "data");

    // Rich slash commands never flag unknownCommand and never trigger AI dispatch
    for (const sample of [
      "/portal tinking-of-ideas",
      "/notes Lisbon Packing List",
      "/applenotes",
      "/voice",
      "/sketch System flow",
      "/3d",
      "/glb",
      "/cite arxiv:1706.03762",
      "/arxiv 1706.03762",
      "/pdf",
      "/code ts\nconst x = 1;",
      "/github owner/repo",
      "/math e^{i\\pi} + 1 = 0",
      "/map 38.7223, -9.1393 (Lisbon)",
      "/social bsky.app/profile/tinking.dev/post/1",
      "/music open.spotify.com/track/123",
      "/slides",
      "/web en.wikipedia.org/wiki/Spatial_hypertext",
    ]) {
      const p = parseCard(sample);
      assert.equal(p.kind, "idea", `${sample} should parse as idea`);
      assert.equal(p.isActionable, false, `${sample} must not dispatch an AI run`);
      assert.equal(p.unknownCommand, undefined, `${sample} must not be flagged as unknown`);
    }

    // /portal <field> works directly as a frameless portal target alongside [[field:...]]
    assert.equal(isPureFieldPortalText("/portal tinking-of-ideas"), true);
    assert.deepEqual(extractFieldPortalTargets("/portal Tinking Design Principles"), [
      "tinking-design-principles",
    ]);

    // 3D .glb Tinks hide their card chrome and render transparent over the Field by default
    const glbCard = {
      id: "c_3d",
      x: 0,
      y: 0,
      w: 320,
      h: 260,
      text: "**Tink.glb**\nSpinning 3D model",
      color: "paper" as const,
      boxId: null,
      locked: false,
      author: "user" as const,
      adoptedHash: null,
      status: "idle" as const,
      lastOutput: null,
      lastError: null,
      lastRunAt: null,
      createdAt: "",
      updatedAt: "",
      meta: {
        attachments: [
          {
            assetId: "a_glb",
            name: "Tink.glb",
            mimeType: "model/gltf-binary",
            sizeBytes: 1024,
            kind: "model3d" as const,
            createdAt: "",
          },
        ],
      },
    };
    assert.equal(has3dModelMedia(glbCard), true);
    assert.equal(isFramelessMediaTink(glbCard), true);
    assert.equal(isFramelessMediaTink({ ...glbCard, meta: { ...glbCard.meta, imageCardMode: "card" } }), false);
  });

  it("converts Apple Notes HTML (headings, checklists, tables, formatting) and unfurls shared icloud.com/notes links", async () => {
    const sampleHtml = `
      <div><h1>Lisbon Launch Notes</h1></div>
      <div><b> Priority </b> items for <i>Friday</i>:</div>
      <ul>
        <li><input type="checkbox" checked> Ship universal card scaling</li>
        <li>☐ Add Apple Notes sync &amp; paste</li>
        <li>• Verify zero dependencies</li>
      </ul>
      <table><tr><th>Item</th><th>Status</th></tr><tr><td>Bundle</td><td>&lt; 500 KB</td></tr></table>
    `;
    const converted = htmlToAppleNoteMarkdown(sampleHtml, "Lisbon Launch Notes");
    assert.equal(converted.title, "Lisbon Launch Notes");
    assert.ok(converted.markdown.includes("**Priority** items for *Friday*:"));
    assert.ok(converted.markdown.includes("- [x] Ship universal card scaling"));
    assert.ok(converted.markdown.includes("- [ ] Add Apple Notes sync & paste"));
    assert.ok(converted.markdown.includes("- Verify zero dependencies"));
    assert.ok(converted.markdown.includes("| Item | Status |"));
    assert.ok(converted.markdown.includes("| Bundle | < 500 KB |"));

    const cardText = buildAppleNoteCardText({ title: converted.title, folder: "Work" }, converted.markdown);
    assert.ok(cardText.startsWith("/notes Lisbon Launch Notes\n"));
    const parsedNote = parseCard(cardText);
    assert.equal(parsedNote.kind, "idea");
    assert.equal(parsedNote.todos.length, 2);
    assert.equal(parsedNote.todos[0]?.checked, true);
    assert.equal(parsedNote.todos[1]?.checked, false);

    assert.deepEqual(parseIcloudNoteUrl("https://www.icloud.com/notes/0a1b2c3d4e5f"), {
      url: "https://www.icloud.com/notes/0a1b2c3d4e5f",
      token: "0a1b2c3d4e5f",
    });
    assert.equal(parseIcloudNoteUrl("https://www.icloud.com/mail/"), null);

    const unfurled = await tryUnfurlSpecialUrl("https://www.icloud.com/notes/0a1b2c3d4e5f", {
      dataDir: os.tmpdir(),
      fetchedAt: "2026-12-09T14:00:00Z",
      fetchText: async () =>
        `<html><head><meta property="og:title" content="Roadmap Ideas - iCloud Notes" /><meta property="og:description" content="Spatial canvas notes &amp; sketches" /></head><body></body></html>`,
      cacheImage: async () => null,
      decodeEntities: (s) => s.replace(/&amp;/g, "&"),
    });
    assert.equal(unfurled?.kind, "apple_note");
    assert.equal(unfurled?.title, "Roadmap Ideas");
    assert.equal(unfurled?.appleNote?.folder, "iCloud Shared");

    // Verify natural default card widths for Apple Notes, Maps, and long scrollable raw text
    const baseCard = {
      id: "c_w",
      x: 0,
      y: 0,
      w: 240,
      h: 120,
      text: "",
      color: "paper" as const,
      boxId: null,
      locked: false,
      author: "user" as const,
      adoptedHash: null,
      status: "idle" as const,
      lastOutput: null,
      lastError: null,
      lastRunAt: null,
      createdAt: "",
      updatedAt: "",
    };
    assert.equal(
      effectiveCardWidth({ ...baseCard, text: "/notes My Note", meta: { appleNote: { title: "My Note" } } }, "idea"),
      340,
    );
    assert.equal(
      effectiveCardWidth({ ...baseCard, text: "📍 38.7223, -9.1393 (Lisbon)", meta: {} }, "idea"),
      340,
    );
    // Long raw text cards widen comfortably to 360px by default for easy scrolling
    assert.equal(
      effectiveCardWidth({ ...baseCard, text: Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of raw text`).join("\n"), meta: {} }, "idea"),
      360,
    );
  });
});

describe("An X post's video is saved as a file of the Field", () => {
  const ALLOWED_HOSTS = new Set(["cdn.syndication.twimg.com", "publish.twitter.com", "pbs.twimg.com", "video.twimg.com"]);
  const POST = "https://x.com/someone/status/1234567890";
  const PIC = "https://pbs.twimg.com/media/thumb.jpg";
  const vid = (bitrate: number | undefined, name: string, contentType = "video/mp4") => ({
    ...(bitrate === undefined ? {} : { bitrate }),
    content_type: contentType,
    url: `https://video.twimg.com/ext_tw_video/1/pu/vid/${name}`,
  });
  const syndication = (media: unknown[], text = "Look at this https://t.co/abc123") =>
    JSON.stringify({
      text,
      user: { name: "Some One", screen_name: "someone" },
      favorite_count: 5,
      mediaDetails: media,
    });
  const videoItem = (type: "video" | "animated_gif", variants: unknown[]) => ({
    type,
    url: "https://t.co/abc123",
    media_url_https: PIC,
    video_info: { duration_millis: 60_000, variants },
  });

  /** Runs the X unfurl against mocks, recording every address any of them is given. */
  async function run(synJson: string | null, cacheVideo?: (list: string[], hint: string) => Promise<string | null>) {
    const asked: string[] = [];
    const videoCalls: Array<[string[], string]> = [];
    const result = await tryUnfurlSpecialUrl(POST, {
      dataDir: os.tmpdir(),
      fetchedAt: "2026-12-11T10:00:00Z",
      fetchText: async (u) => {
        asked.push(u);
        if (u.includes("cdn.syndication.twimg.com")) return synJson;
        return null;
      },
      cacheImage: async (u) => {
        asked.push(u);
        return "0123456789-thumb.jpg";
      },
      ...(cacheVideo
        ? {
            cacheVideo: async (list: string[], hint: string) => {
              asked.push(...list);
              videoCalls.push([list, hint]);
              return cacheVideo(list, hint);
            },
          }
        : {}),
      decodeEntities: (s) => s,
    });
    for (const u of asked) assert.ok(ALLOWED_HOSTS.has(new URL(u).hostname), `asked a host it must not: ${u}`);
    return { result, asked, videoCalls };
  }

  it("orders the mp4 addresses to try and leaves out everything else", () => {
    const list = [
      vid(832_000, "a.mp4"),
      vid(2_176_000, "b.mp4"),
      vid(10_368_000, "c.mp4"),
      vid(5_000_000, "d.mp4"),
      { content_type: "application/x-mpegURL", url: "https://video.twimg.com/pl/list.m3u8" },
      { url: "https://video.twimg.com/plain/e.mp4?tag=1" },
      { url: "https://video.twimg.com/plain/f.m3u8" },
      { bitrate: 9, content_type: "video/mp4" },
      null,
      "junk",
    ];
    assert.deepEqual(mp4Variants(list), [
      "https://video.twimg.com/ext_tw_video/1/pu/vid/b.mp4",
      "https://video.twimg.com/plain/e.mp4?tag=1",
      "https://video.twimg.com/ext_tw_video/1/pu/vid/a.mp4",
      "https://video.twimg.com/ext_tw_video/1/pu/vid/d.mp4",
      "https://video.twimg.com/ext_tw_video/1/pu/vid/c.mp4",
    ]);
    assert.deepEqual(mp4Variants(null), []);
    assert.deepEqual(mp4Variants("a string"), []);
    assert.deepEqual(mp4Variants([{ content_type: "video/mp4" }, { bitrate: 5 }]), []);
  });

  it("saves the video once, best address first, takes the short link out and keeps the picture", async () => {
    const { result, videoCalls } = await run(
      syndication([videoItem("video", [vid(832_000, "low.mp4"), vid(2_176_000, "hd.mp4"), vid(10_368_000, "big.mp4")])]),
      async () => "abcdef0123-x-1234567890.mp4",
    );
    const at = (n: string) => `https://video.twimg.com/ext_tw_video/1/pu/vid/${n}`;
    assert.deepEqual(videoCalls, [[[at("hd.mp4"), at("low.mp4"), at("big.mp4")], "x-1234567890.mp4"]]);
    assert.equal(result?.kind, "social");
    assert.equal(result?.social?.text, "Look at this");
    assert.equal(result?.previewAssetId, "0123456789-thumb.jpg");
    assert.equal(result?.social?.videoAssetId, "abcdef0123-x-1234567890.mp4");
    assert.equal(result?.social?.isGif, undefined);
  });

  it("offers no more than three addresses", async () => {
    const variants = [vid(2_176_000, "1.mp4"), vid(1_000_000, "2.mp4"), vid(800_000, "3.mp4"), vid(500_000, "4.mp4")];
    const none = await run(syndication([videoItem("video", variants)]), async () => null);
    assert.deepEqual(none.videoCalls.map(([list]) => list.map((u) => u.split("/").pop())), [["1.mp4", "2.mp4", "3.mp4"]]);
    assert.equal(none.result?.kind, "social");
    assert.equal(none.result?.previewAssetId, "0123456789-thumb.jpg");
    assert.equal("videoAssetId" in (none.result?.social ?? {}), false);
    assert.equal("isGif" in (none.result?.social ?? {}), false);
  });

  it("marks a GIF, and sets neither key on a post with pictures only", async () => {
    const gif = await run(
      syndication([videoItem("animated_gif", [vid(0, "tweet_video.mp4")])]),
      async () => "abcdef0123-x-1234567890.mp4",
    );
    assert.equal(gif.result?.social?.videoAssetId, "abcdef0123-x-1234567890.mp4");
    assert.equal(gif.result?.social?.isGif, true);

    const pics = await run(
      syndication([{ type: "photo", url: "https://t.co/abc123", media_url_https: PIC }]),
      async () => "never",
    );
    assert.equal(pics.videoCalls.length, 0);
    assert.equal(pics.result?.social?.text, "Look at this");
    assert.equal(pics.result?.previewAssetId, "0123456789-thumb.jpg");
    assert.equal("videoAssetId" in (pics.result?.social ?? {}), false);
    assert.equal("isGif" in (pics.result?.social ?? {}), false);
  });

  it("fetches nothing from an address that is not https://video.twimg.com/", async () => {
    for (const bad of [
      "https://evil.example/v.mp4",
      "http://video.twimg.com/v.mp4",
      "https://video.twimg.com.evil.example/v.mp4",
      "https://pbs.twimg.com/v.mp4",
      "https://user:pw@video.twimg.com/v.mp4",
      "https://video.twimg.com:8443/v.mp4",
    ]) {
      const asked: string[] = [];
      const result = await tryUnfurlSpecialUrl(POST, {
        dataDir: os.tmpdir(),
        fetchedAt: "2026-12-11T10:00:00Z",
        fetchText: async (u) => {
          asked.push(u);
          return u.includes("cdn.syndication.twimg.com")
            ? syndication([videoItem("video", [{ bitrate: 800_000, content_type: "video/mp4", url: bad }])])
            : null;
        },
        cacheImage: async (u) => {
          asked.push(u);
          return "0123456789-thumb.jpg";
        },
        cacheVideo: async (list) => {
          asked.push(...list);
          return "abcdef0123-x-1234567890.mp4";
        },
        decodeEntities: (s) => s,
      });
      assert.ok(!asked.includes(bad), `fetched ${bad}`);
      assert.equal(result?.previewAssetId, "0123456789-thumb.jpg");
      assert.equal("videoAssetId" in (result?.social ?? {}), false);
    }
  });

  it("comes back with its picture and no video keys when the video cannot be saved", async () => {
    const synJson = syndication([videoItem("video", [vid(800_000, "a.mp4")])]);
    for (const r of [await run(synJson, async () => null), await run(synJson)]) {
      assert.equal(r.result?.kind, "social");
      assert.equal(r.result?.previewAssetId, "0123456789-thumb.jpg");
      assert.equal("videoAssetId" in (r.result?.social ?? {}), false);
      assert.equal("isGif" in (r.result?.social ?? {}), false);
    }
    // The oEmbed fallback asks only X's own host.
    const fallback = await run(null, async () => "never");
    assert.ok(fallback.asked.some((u) => new URL(u).hostname === "publish.twitter.com"));
  });

  it("through unfurlUrl: stores only a real mp4 under the cap, named after the post", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-x-video-"));
    const realLookup = dns.promises.lookup;
    // No name is looked up for real: every host answers a public address.
    (dns.promises as { lookup: unknown }).lookup = async () => [{ address: "93.184.216.34", family: 4 }];
    try {
      const synJson = syndication([videoItem("video", [vid(800_000, "a.mp4")])]);
      const fakeMp4 = Buffer.alloc(2048, 0x42);
      const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
      const make = (video: () => Response) => {
        const asked: string[] = [];
        const f: typeof fetch = async (input) => {
          const u = String(input instanceof Request ? input.url : input);
          asked.push(u);
          const host = new URL(u).hostname;
          if (host === "cdn.syndication.twimg.com") return new Response(synJson, { headers: { "content-type": "application/json" } });
          if (host === "pbs.twimg.com") return new Response(fakeJpg, { headers: { "content-type": "image/jpeg" } });
          if (host === "video.twimg.com") return video();
          return new Response("no", { status: 404 });
        };
        return { f, asked };
      };
      const assets = () => (fs.existsSync(path.join(dir, "assets")) ? fs.readdirSync(path.join(dir, "assets")) : []);

      const html = make(() => new Response("<html></html>", { headers: { "content-type": "text/html" } }));
      const a = await unfurlUrl(dir, POST, html.f);
      assert.equal("videoAssetId" in (a.social ?? {}), false);
      assert.ok(a.previewAssetId);
      assert.equal(assets().filter((n) => n.endsWith(".mp4")).length, 0);

      const big = make(() => new Response(fakeMp4, { headers: { "content-type": "video/mp4", "content-length": String(21 * 1024 * 1024) } }));
      const b = await unfurlUrl(dir, POST, big.f);
      assert.equal("videoAssetId" in (b.social ?? {}), false);
      assert.equal(assets().filter((n) => n.endsWith(".mp4")).length, 0);

      const good = make(() => new Response(fakeMp4, { headers: { "content-type": "video/mp4; codecs=avc1" } }));
      const c = await unfurlUrl(dir, POST, good.f);
      assert.match(String(c.social?.videoAssetId), /^[0-9a-f]{10}-x-1234567890\.mp4$/);
      assert.ok(assets().includes(String(c.social?.videoAssetId)));
      assert.equal(fs.statSync(path.join(dir, "assets", String(c.social?.videoAssetId))).size, fakeMp4.length);

      for (const u of [...html.asked, ...big.asked, ...good.asked]) {
        assert.ok(ALLOWED_HOSTS.has(new URL(u).hostname) || new URL(u).hostname === "x.com", `asked ${u}`);
      }
    } finally {
      (dns.promises as { lookup: unknown }).lookup = realLookup;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("put_card stores the Autoplay switch only as a boolean", async () => {
    await withTempStore(async (store, dir) => {
      const c = store.putCard("main", { text: "a video", author: "user" });
      const on = (await handleAppSync(
        store,
        {
          action: "put_card",
          field: "main",
          clientRevision: store.load("main").revision,
          card: { id: c.id, text: c.text, color: c.color, meta: { videoAutoplay: true } },
        },
        { cwd: dir },
      )) as { delta?: true; updatedCards?: Array<{ id: string; meta?: { videoAutoplay?: unknown } }> };
      assert.equal(on.delta, true);
      assert.equal(on.updatedCards?.find((x) => x.id === c.id)?.meta?.videoAutoplay, true);
      assert.equal(store.load("main").cards.find((x) => x.id === c.id)?.meta?.videoAutoplay, true);

      await handleAppSync(
        store,
        { action: "put_card", field: "main", card: { id: c.id, text: c.text, color: c.color, meta: { videoAutoplay: "yes" } } } as never,
        { cwd: dir },
      );
      assert.equal(store.load("main").cards.find((x) => x.id === c.id)?.meta?.videoAutoplay, true);
      const fresh = store.putCard("main", { text: "another", author: "user", meta: { videoAutoplay: 1 } as never });
      assert.equal("videoAutoplay" in (store.load("main").cards.find((x) => x.id === fresh.id)?.meta ?? {}), false);

      await handleAppSync(
        store,
        { action: "put_card", field: "main", card: { id: c.id, text: c.text, color: c.color, meta: { videoAutoplay: false } } },
        { cwd: dir },
      );
      assert.equal(store.load("main").cards.find((x) => x.id === c.id)?.meta?.videoAutoplay, false);
    });
  });

  it("leaves a Reddit video post as it was: no video keys, nothing saved", async () => {
    let videoAsked = 0;
    const result = await tryUnfurlSpecialUrl("https://reddit.com/r/videos/comments/abc123/a_clip", {
      dataDir: os.tmpdir(),
      fetchedAt: "2026-12-11T10:00:00Z",
      fetchText: async () =>
        JSON.stringify([
          {
            data: {
              children: [
                {
                  data: {
                    title: "A clip",
                    author: "someone",
                    score: 10,
                    num_comments: 2,
                    preview: { images: [{ source: { url: "https://preview.redd.it/p.jpg" } }] },
                    secure_media: { reddit_video: { fallback_url: "https://v.redd.it/x/DASH_720.mp4", is_gif: false } },
                    media: { reddit_video: { fallback_url: "https://v.redd.it/x/DASH_720.mp4" } },
                  },
                },
              ],
            },
          },
        ]),
      cacheImage: async () => "0123456789-p.jpg",
      cacheVideo: async () => {
        videoAsked++;
        return "never";
      },
      decodeEntities: (s) => s,
    });
    assert.equal(videoAsked, 0);
    assert.deepEqual(result?.social, {
      platform: "reddit",
      authorName: "r/videos",
      authorHandle: "u/someone",
      text: "A clip",
      stats: `▲ ${(10).toLocaleString()} · 💬 ${(2).toLocaleString()}`,
    });
    assert.equal(result?.previewAssetId, "0123456789-p.jpg");
  });
});

describe("A post's video comes from X's video host only, within one time limit, two at a time", () => {
  const V = (p: string) => `https://video.twimg.com${p}`;
  const MP4 = (tag: string) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.from(tag)]);
  const mp4 = (tag: string) => new Response(MP4(tag), { headers: { "content-type": "video/mp4" } });
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });
  /** What each test leaves running is ended when it ends, so a test that breaks fails and the file ends. */
  const ends = new Set<() => void>();
  /** Answers only when the request is given up on (as a real fetch does then), or when the test ends. */
  const never = (init: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      ends.add(() => reject(new Error("the test ended")));
    });
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  let dir = "";
  let realLookup: typeof dns.promises.lookup;

  /**
   * An X post with these video addresses, through unfurlUrl. Every request that is not the post's
   * text or picture is recorded in `asked`; video.twimg.com by https is answered by `video`, any
   * other address by a file that must never be saved.
   */
  async function unfurlWith(
    addresses: string[],
    video: (url: string, init: RequestInit) => Response | Promise<Response>,
    post = "https://x.com/a/status/1234567890",
    seen = { pictures: 0 },
  ) {
    const asked: string[] = [];
    const syn = JSON.stringify({
      text: "A clip https://t.co/abc",
      user: { name: "A", screen_name: "a" },
      mediaDetails: [{
        type: "video",
        url: "https://t.co/abc",
        media_url_https: "https://pbs.twimg.com/media/p.jpg",
        video_info: { variants: addresses.map((url, i) => ({ bitrate: 900_000 - i, content_type: "video/mp4", url })) },
      }],
    });
    const f: typeof fetch = async (input, init) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      if (u.hostname === "cdn.syndication.twimg.com") return new Response(syn, { headers: { "content-type": "application/json" } });
      if (u.hostname === "pbs.twimg.com") {
        seen.pictures++;
        return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), { headers: { "content-type": "image/jpeg" } });
      }
      asked.push(u.href);
      if (u.protocol === "https:" && u.host === "video.twimg.com" && !u.username) return video(u.href, init ?? {});
      return mp4("elsewhere");
    };
    const t0 = Date.now();
    const r = await unfurlUrl(dir, post, f);
    return { r, asked, ms: Date.now() - t0 };
  }
  const saved = (id: unknown) => fs.readFileSync(path.join(dir, "assets", String(id))).subarray(12).toString();
  const nothingElsewhere = () => {
    for (const n of fs.existsSync(path.join(dir, "assets")) ? fs.readdirSync(path.join(dir, "assets")) : []) {
      assert.ok(!fs.readFileSync(path.join(dir, "assets", n)).includes("elsewhere"), `saved a file from elsewhere: ${n}`);
    }
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-x-video-net-"));
    realLookup = dns.promises.lookup;
    // No name is looked up for real: every host answers a public address.
    (dns.promises as { lookup: unknown }).lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  });
  afterEach(() => {
    for (const end of ends) end();
    ends.clear();
    (dns.promises as { lookup: unknown }).lookup = realLookup;
    videoNet.limitMs = 30_000;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("follows no redirect off https://video.twimg.com, saves nothing from it and tries the next address", { timeout: 10_000 }, async () => {
    for (const away of [
      "https://evil.example/stolen.mp4",
      "https://video.twimg.com.evil.example/a.mp4",
      "http://video.twimg.com/a.mp4",
      "https://video.twimg.com:8443/a.mp4",
      "https://u:p@video.twimg.com/a.mp4",
    ]) {
      const { r, asked } = await unfurlWith([V("/first.mp4"), V("/second.mp4")], (u) =>
        u === V("/first.mp4") ? redirect(away) : u === V("/second.mp4") ? mp4("second") : new Response("no", { status: 404 }),
      );
      assert.deepEqual(asked, [V("/first.mp4"), V("/second.mp4")], `redirect to ${away}`);
      assert.equal(saved(r.social?.videoAssetId), "second", `redirect to ${away}`);
      nothingElsewhere();
    }
    // A chain that leaves on its second hop.
    const chain = await unfurlWith([V("/first.mp4"), V("/second.mp4")], (u) =>
      u === V("/first.mp4") ? redirect(V("/hop2.mp4")) : u === V("/hop2.mp4") ? redirect("https://evil.example/2.mp4") : mp4("second"),
    );
    assert.deepEqual(chain.asked, [V("/first.mp4"), V("/hop2.mp4"), V("/second.mp4")]);
    assert.equal(saved(chain.r.social?.videoAssetId), "second");
    nothingElsewhere();
  });

  it("asks no first address with a user name or a port, and follows a redirect that stays on https://video.twimg.com", { timeout: 10_000 }, async () => {
    const first = await unfurlWith(
      ["https://u:p@video.twimg.com/a.mp4", "https://video.twimg.com:8443/b.mp4", V("/good.mp4")],
      (u) => (u === V("/good.mp4") ? mp4("good") : mp4("elsewhere")),
    );
    assert.deepEqual(first.asked, [V("/good.mp4")]);
    assert.equal(saved(first.r.social?.videoAssetId), "good");

    const moved = await unfurlWith([V("/a.mp4")], (u) => (u === V("/a.mp4") ? redirect("/moved.mp4") : mp4("moved")));
    assert.deepEqual(moved.asked, [V("/a.mp4"), V("/moved.mp4")]);
    assert.equal(saved(moved.r.social?.videoAssetId), "moved");
  });

  it("tries the next address when one is refused, stops at the first saved, and stores an .mp4 of type video/mp4", { timeout: 10_000 }, async () => {
    const { r, asked } = await unfurlWith([V("/1.mp4"), V("/2.mp4"), V("/3.mp4")], (u) =>
      u === V("/1.mp4") ? new Response("<html></html>", { headers: { "content-type": "text/html" } }) : mp4(u.slice(-5)),
    );
    assert.deepEqual(asked, [V("/1.mp4"), V("/2.mp4")]);
    const id = String(r.social?.videoAssetId);
    assert.equal(saved(id), "2.mp4");
    assert.match(id, /^[0-9a-f]{10}-x-1234567890\.mp4$/);
    assert.equal(readAssetBuffer(dir, id).mimeType, "video/mp4");
    assert.ok(r.previewAssetId);
  });

  /** A 302 with a 60 MiB body, counting what is read of it. */
  const bigRedirect = (to: string, log: { read: number; cancelled: number }) =>
    new Response(
      new ReadableStream<Uint8Array>({
        pull(c) {
          if (log.read >= 60 * 1024 * 1024) return c.close();
          log.read += 64 * 1024;
          c.enqueue(new Uint8Array(64 * 1024));
        },
        cancel: () => void log.cancelled++,
      }),
      { status: 302, headers: { location: to } },
    );

  it("cancels the body of every redirect, followed or refused, for the video and for the other callers", { timeout: 10_000 }, async () => {
    const log = { read: 0, cancelled: 0 };
    const { r } = await unfurlWith([V("/away.mp4"), V("/moved.mp4")], (u) =>
      u === V("/away.mp4")
        ? bigRedirect("https://evil.example/a.mp4", log)
        : u === V("/moved.mp4")
          ? bigRedirect(V("/ok.mp4"), log)
          : mp4("ok"),
    );
    assert.equal(saved(r.social?.videoAssetId), "ok");
    assert.equal(log.cancelled, 2, "both redirects' bodies are cancelled");
    assert.ok(log.read < 300 * 1024, `read ${log.read} bytes of the redirects' bodies`);

    // A web page and its preview picture, each behind a redirect.
    const page = { read: 0, cancelled: 0 };
    const f: typeof fetch = async (input) => {
      const u = String(input instanceof Request ? input.url : input);
      if (u === "https://site.example/a") return bigRedirect("https://site.example/page", page);
      if (u === "https://site.example/page") {
        return new Response('<html><head><title>T</title><meta property="og:image" content="https://site.example/i"></head></html>', {
          headers: { "content-type": "text/html" },
        });
      }
      if (u === "https://site.example/i") return bigRedirect("https://site.example/i.png", page);
      if (u === "https://site.example/i.png") return new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), { headers: { "content-type": "image/png" } });
      return new Response("no", { status: 404 });
    };
    const link = await unfurlUrl(dir, "https://site.example/a", f);
    assert.equal(link.title, "T");
    assert.ok(link.previewAssetId);
    assert.equal(page.cancelled, 2);
    assert.ok(page.read < 300 * 1024, `read ${page.read} bytes`);
  });

  it("cancels the body of a response it gives up on", { timeout: 10_000 }, async () => {
    const cancelled: string[] = [];
    const body = (name: string) =>
      new ReadableStream<Uint8Array>({
        pull: () => sleep(5),
        cancel: () => void cancelled.push(name),
      });
    const { r } = await unfurlWith([V("/404.mp4"), V("/html.mp4"), V("/ok.mp4")], (u) =>
      u === V("/404.mp4")
        ? new Response(body("404"), { status: 404, headers: { "content-type": "video/mp4" } })
        : u === V("/html.mp4")
          ? new Response(body("html"), { headers: { "content-type": "text/html" } })
          : mp4("ok"),
    );
    assert.deepEqual(cancelled, ["404", "html"]);
    assert.equal(saved(r.social?.videoAssetId), "ok");
  });

  it("three addresses that never finish end at one limit, with the picture and no video", { timeout: 3_000 }, async () => {
    videoNet.limitMs = 100;
    const { r, asked, ms } = await unfurlWith([V("/1.mp4"), V("/2.mp4"), V("/3.mp4")], (_u, init) => never(init));
    assert.deepEqual(asked, [V("/1.mp4")], "no address is tried after the limit");
    assert.ok(ms >= 90 && ms < 2_000, `took ${ms} ms`);
    assert.ok(r.previewAssetId);
    assert.equal("videoAssetId" in (r.social ?? {}), false);
    assert.equal("isGif" in (r.social ?? {}), false);
  });

  it("a slow first address leaves the second only what is left of the limit", { timeout: 3_000 }, async () => {
    videoNet.limitMs = 400;
    let secondHad = -1;
    const { r, asked } = await unfurlWith([V("/slow.mp4"), V("/second.mp4")], async (u, init) => {
      if (u === V("/slow.mp4")) {
        await sleep(250);
        return new Response("no", { status: 404 });
      }
      const t = Date.now();
      return never(init).finally(() => (secondHad = Date.now() - t));
    });
    assert.deepEqual(asked, [V("/slow.mp4"), V("/second.mp4")]);
    assert.ok(secondHad >= 0 && secondHad < 300, `the second address had ${secondHad} ms of a 400 ms limit after 250 ms were spent`);
    assert.equal("videoAssetId" in (r.social ?? {}), false);
  });

  it("after the limit no bytes arrive", { timeout: 3_000 }, async () => {
    videoNet.limitMs = 100;
    let sent = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const { r, ms } = await unfurlWith([V("/dribble.mp4")], (_u, init) => {
      // Like a real fetch: giving up on the request also ends its body.
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          timer = setInterval(() => {
            c.enqueue(new Uint8Array(512));
            sent += 512;
          }, 10);
          ends.add(() => {
            clearInterval(timer);
            c.error(new Error("the test ended"));
          });
          init.signal?.addEventListener("abort", () => {
            clearInterval(timer);
            c.error(init.signal?.reason);
          });
        },
        cancel: () => clearInterval(timer),
      });
      return new Response(body, { headers: { "content-type": "video/mp4" } });
    });
    const atEnd = sent;
    await sleep(60);
    clearInterval(timer);
    assert.equal(sent, atEnd, "bytes kept arriving after the limit");
    assert.ok(ms < 2_000, `took ${ms} ms`);
    assert.ok(r.previewAssetId);
    assert.equal("videoAssetId" in (r.social ?? {}), false);
  });

  it("eight posts at once: two downloads at a time, all eight end, in the order they came; pictures do not wait", { timeout: 10_000 }, async () => {
    let inFlight = 0;
    let most = 0;
    const started: string[] = [];
    const seen = { pictures: 0 };
    let picturesWhenThirdStarted = -1;
    const video = (u: string) => {
      started.push(u.split("/").pop()!);
      if (started.length === 3) picturesWhenThirdStarted = seen.pictures;
      most = Math.max(most, ++inFlight);
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          setTimeout(() => {
            c.enqueue(MP4(u));
            c.close();
            inFlight--;
          }, 10);
        },
      });
      return new Response(body, { headers: { "content-type": "video/mp4" } });
    };
    const rs = await Promise.all(
      Array.from({ length: 8 }, (_, i) => unfurlWith([V(`/v${i}.mp4`)], video, `https://x.com/a/status/${1000 + i}`, seen)),
    );
    assert.equal(most, 2);
    assert.deepEqual(started, Array.from({ length: 8 }, (_, i) => `v${i}.mp4`));
    assert.equal(rs.filter(({ r }) => r.social?.videoAssetId).length, 8);
    assert.equal(picturesWhenThirdStarted, 8);
  });
});

describe("An X post's picture and video", () => {
  it("are saved at the same time, not one after the other", async () => {
    const events: string[] = [];
    const slow = async (name: string, id: string) => {
      events.push(`${name} starts`);
      await new Promise((r) => setTimeout(r, 10));
      events.push(`${name} ends`);
      return id;
    };
    const result = await tryUnfurlSpecialUrl("https://x.com/a/status/42", {
      dataDir: os.tmpdir(),
      fetchedAt: "2026-12-11T10:00:00Z",
      fetchText: async (u) =>
        u.includes("cdn.syndication.twimg.com")
          ? JSON.stringify({
              text: "t",
              user: { name: "A", screen_name: "a" },
              mediaDetails: [{
                type: "video",
                media_url_https: "https://pbs.twimg.com/media/p.jpg",
                video_info: { variants: [{ bitrate: 800_000, content_type: "video/mp4", url: "https://video.twimg.com/v.mp4" }] },
              }],
            })
          : null,
      cacheImage: () => slow("picture", "0123456789-p.jpg"),
      cacheVideo: () => slow("video", "abcdef0123-x-42.mp4"),
      decodeEntities: (s) => s,
    });
    assert.deepEqual(events.slice(0, 2).sort(), ["picture starts", "video starts"]);
    assert.equal(result?.previewAssetId, "0123456789-p.jpg");
    assert.equal(result?.social?.videoAssetId, "abcdef0123-x-42.mp4");
  });
});

describe("The sync delta", () => {
  it("counts a change of the Autoplay switch alone as a change", async () => {
    await withTempStore(async (store, dir) => {
      const c = store.putCard("main", { text: "a video", author: "user" });
      // The clock stands still, so the switch is the only thing that differs between the two saves.
      mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-11T12:00:00Z") });
      try {
        const put = (videoAutoplay: boolean) =>
          handleAppSync(
            store,
            {
              action: "put_card",
              field: "main",
              clientRevision: store.load("main").revision,
              card: { id: c.id, text: c.text, color: c.color, meta: { videoAutoplay } },
            },
            { cwd: dir },
          ) as Promise<{ delta?: true; updatedCards?: Array<{ id: string; updatedAt: string; meta?: { videoAutoplay?: unknown } }> }>;
        const on = await put(true);
        const off = await put(false);
        assert.equal(off.delta, true);
        const card = off.updatedCards?.find((x) => x.id === c.id);
        assert.ok(card, "the switched Tink is in the delta");
        assert.equal(card.meta?.videoAutoplay, false);
        assert.equal(card.updatedAt, on.updatedCards?.find((x) => x.id === c.id)?.updatedAt);
      } finally {
        mock.timers.reset();
      }
    });
  });
});

describe("A post shows its text and picture at once; its video lands later", () => {
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const POST = (id: number) => `https://x.com/a/status/${id}`;
  const V = (id: number) => `https://video.twimg.com/v${id}.mp4`;
  const MP4 = (tag: string) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.from(tag)]);
  const ends = new Set<() => void>();
  let realLookup: typeof dns.promises.lookup;

  /**
   * Video answers the test lets go: each waits for `go()`, gives up as a real fetch does when its
   * request is given up on, and ends when the test ends. `asked` and `stopped` record the addresses.
   */
  function gate() {
    let open = false;
    const waiting = new Set<() => void>();
    const asked: string[] = [];
    const stopped: string[] = [];
    let inFlight = 0;
    let most = 0;
    const answer = (u: string, init: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        asked.push(u);
        most = Math.max(most, ++inFlight);
        const send = () => {
          inFlight--;
          resolve(new Response(MP4(u), { headers: { "content-type": "video/mp4" } }));
        };
        init.signal?.addEventListener("abort", () => {
          stopped.push(u);
          inFlight--;
          reject(init.signal?.reason);
        });
        ends.add(() => reject(new Error("the test ended")));
        if (open) send();
        else waiting.add(send);
      });
    return {
      answer,
      asked,
      stopped,
      most: () => most,
      go() {
        open = true;
        for (const send of waiting) send();
        waiting.clear();
      },
    };
  }
  type Gate = ReturnType<typeof gate>;

  const xFetch =
    (id: number, video: Gate, type = "video"): typeof fetch =>
    async (input, init) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      if (u.hostname === "cdn.syndication.twimg.com") {
        return new Response(
          JSON.stringify({
            text: `post ${id} https://t.co/x`,
            user: { name: "A", screen_name: "a" },
            mediaDetails: [{
              type,
              url: "https://t.co/x",
              media_url_https: `https://pbs.twimg.com/media/${id}.jpg`,
              video_info: { variants: [{ bitrate: 800_000, content_type: "video/mp4", url: V(id) }] },
            }],
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      if (u.hostname === "pbs.twimg.com") return new Response(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, id % 256]), { headers: { "content-type": "image/jpeg" } });
      if (u.hostname === "video.twimg.com") return video.answer(u.href, init ?? {});
      return new Response("no", { status: 404 });
    };
  const addPost = (store: FieldStore, id: number, video: Gate, cardId?: string, type?: string) =>
    store.addLink("main", { url: POST(id), cardId, customFetch: xFetch(id, video, type), author: "user" });
  const cardOf = (store: FieldStore, cardId: string) => store.load("main").cards.find((c) => c.id === cardId);
  const linkOf = (store: FieldStore, cardId: string, id: number) => cardOf(store, cardId)?.meta?.unfurls?.[POST(id)];
  const videoOf = (store: FieldStore, cardId: string, id: number) => linkOf(store, cardId, id)?.social?.videoAssetId;
  const mp4s = (dir: string) => (fs.existsSync(path.join(dir, "assets")) ? fs.readdirSync(path.join(dir, "assets")).filter((n) => n.endsWith(".mp4")) : []);
  const until = async (ok: () => boolean, what: string) => {
    const t0 = Date.now();
    while (!ok()) {
      if (Date.now() - t0 > 4_000) throw new Error(`waited 4 s for ${what}`);
      await sleep(5);
    }
  };
  /** A store whose first write is done, so each later write is one undo step. */
  const withStore = (fn: (store: FieldStore, dir: string) => Promise<void>) =>
    withTempStore(async (store, dir) => {
      store.putCard("main", { text: "first", author: "user" });
      try {
        await fn(store, dir);
      } finally {
        store.close();
      }
    });

  beforeEach(() => {
    realLookup = dns.promises.lookup;
    (dns.promises as { lookup: unknown }).lookup = async () => [{ address: "93.184.216.34", family: 4 }];
  });
  afterEach(() => {
    for (const end of ends) end();
    ends.clear();
    (dns.promises as { lookup: unknown }).lookup = realLookup;
    videoNet.atOnce = 2;
  });

  it("20 posts at once: every Tink has its text and picture before any video is done, then every video lands", { timeout: 8_000 }, async () => {
    await withStore(async (store) => {
      const video = gate();
      const added = await Promise.all(Array.from({ length: 20 }, (_, i) => addPost(store, 100 + i, video)));
      for (const [i, { card }] of added.entries()) {
        const c = cardOf(store, card.id)!;
        assert.ok(c.text.includes(POST(100 + i)));
        assert.ok(linkOf(store, card.id, 100 + i)?.previewAssetId, "the picture is on the Tink");
        assert.equal(linkOf(store, card.id, 100 + i)?.social?.text, `post ${100 + i}`);
        assert.equal(videoOf(store, card.id, 100 + i), undefined, "no video is done yet");
      }
      video.go();
      await until(() => added.every(({ card }, i) => videoOf(store, card.id, 100 + i)), "every video");
      assert.equal(video.most(), 2);
      for (const [i, { card }] of added.entries()) assert.match(String(videoOf(store, card.id, 100 + i)), new RegExp(`-x-${100 + i}\\.mp4$`));
    });
  });

  it("a slow pair at the head of the line does not delay the others' pictures", { timeout: 8_000 }, async () => {
    await withStore(async (store) => {
      const slow = gate();
      const quick = gate();
      const head = await Promise.all([addPost(store, 1, slow), addPost(store, 2, slow)]);
      await until(() => slow.asked.length === 2, "the slow pair to start");
      const rest = await Promise.all([3, 4, 5].map((id) => addPost(store, id, quick)));
      for (const [i, { card }] of rest.entries()) assert.ok(linkOf(store, card.id, 3 + i)?.previewAssetId);
      assert.equal(quick.asked.length, 0, "the others wait for a place in the line");
      quick.go();
      slow.go();
      await until(() => [...head, ...rest].every(({ card }, i) => videoOf(store, card.id, 1 + i)), "every video");
    });
  });

  it("writes nothing and keeps no file when the Tink or its link is gone; a download not yet begun is not started", { timeout: 8_000 }, async () => {
    videoNet.atOnce = 1; // one at a time, so the order of the line is the order things end
    for (const change of ["delete the Tink", "remove the link", "replace the link"] as const) {
      await withStore(async (store, dir) => {
        const ahead = gate();
        const target = gate();
        const after = gate();
        await addPost(store, 1, ahead);
        const { card } = await addPost(store, 2, target);
        const last = await addPost(store, 3, after);
        if (change === "delete the Tink") store.deleteCard("main", card.id);
        else store.putCard("main", { id: card.id, text: change === "remove the link" ? "just words" : `see ${POST(9)}`, author: "user" });
        ahead.go();
        target.go();
        after.go();
        await until(() => !!videoOf(store, last.card.id, 3), "the post after it");
        assert.deepEqual(target.asked, [], `${change}: not started`);
        assert.equal(mp4s(dir).some((n) => n.includes("x-2.mp4")), false, `${change}: no file`);
        if (change !== "delete the Tink") assert.equal(videoOf(store, card.id, 2), undefined);
      });
    }
    // Deleted while its download runs: it finishes, nothing is written, no file is kept.
    await withStore(async (store, dir) => {
      const target = gate();
      const after = gate();
      const { card } = await addPost(store, 2, target);
      const last = await addPost(store, 3, after);
      await until(() => target.asked.length === 1, "the download to begin");
      store.deleteCard("main", card.id);
      target.go();
      after.go();
      await until(() => !!videoOf(store, last.card.id, 3), "the post after it");
      assert.equal(mp4s(dir).some((n) => n.includes("x-2.mp4")), false);
    });
  });

  it("an edit of the Tink's text during the download is kept, and the video arrives", { timeout: 8_000 }, async () => {
    await withStore(async (store) => {
      const video = gate();
      const { card } = await addPost(store, 7, video);
      await until(() => video.asked.length === 1, "the download to begin");
      store.putCard("main", { id: card.id, text: `my words\n${POST(7)}`, author: "user" });
      video.go();
      await until(() => !!videoOf(store, card.id, 7), "the video");
      assert.equal(cardOf(store, card.id)?.text, `my words\n${POST(7)}`);
      assert.equal(cardOf(store, card.id)?.author, "user");
      assert.equal(linkOf(store, card.id, 7)?.social?.text, "post 7");
    });
  });

  it("the late write sets isGif for a GIF post and a new updatedAt, so the open page redraws the Tink", { timeout: 8_000 }, async () => {
    await withStore(async (store) => {
      const video = gate();
      const { card } = await addPost(store, 11, video, undefined, "animated_gif");
      const first = cardOf(store, card.id)!.updatedAt;
      assert.equal(linkOf(store, card.id, 11)?.social?.isGif, undefined);
      await sleep(5);
      video.go();
      await until(() => !!videoOf(store, card.id, 11), "the video");
      assert.equal(linkOf(store, card.id, 11)?.social?.isGif, true);
      assert.notEqual(cardOf(store, card.id)!.updatedAt, first);
    });
  });

  it("writes nothing when the link already has a video by the time its download ends", { timeout: 8_000 }, async () => {
    videoNet.atOnce = 1; // so the post after it ends after it
    await withStore(async (store, dir) => {
      const video = gate();
      const { card } = await addPost(store, 12, video);
      await until(() => video.asked.length === 1, "the download to begin");
      const link = linkOf(store, card.id, 12)!;
      store.putCard("main", {
        id: card.id,
        text: cardOf(store, card.id)!.text,
        author: "user",
        meta: { unfurls: { [POST(12)]: { ...link, social: { ...link.social!, videoAssetId: "0123456789-mine.mp4" } } } },
      });
      const after = gate();
      after.go();
      const last = await addPost(store, 13, after);
      video.go();
      await until(() => !!videoOf(store, last.card.id, 13), "the post after it");
      assert.equal(videoOf(store, card.id, 12), "0123456789-mine.mp4");
      assert.equal(mp4s(dir).some((n) => n.includes("x-12.mp4")), false);
    });
  });

  it("the late write is one undo step, as the first write is", { timeout: 8_000 }, async () => {
    await withStore(async (store) => {
      const video = gate();
      video.go();
      const { card } = await addPost(store, 8, video);
      await until(() => !!videoOf(store, card.id, 8), "the video");
      store.undo("main");
      assert.ok(linkOf(store, card.id, 8)?.previewAssetId, "undo takes the video away and keeps the post");
      assert.equal(videoOf(store, card.id, 8), undefined);
      store.undo("main");
      assert.equal(cardOf(store, card.id), undefined, "a second undo takes the post away");
      store.redo("main");
      assert.equal(videoOf(store, card.id, 8), undefined);
      store.redo("main");
      assert.ok(videoOf(store, card.id, 8), "redo brings the video back");
    });
  });

  it("closing the store while a video waits or downloads: nothing written after, nothing printed", { timeout: 8_000 }, async () => {
    videoNet.atOnce = 1;
    const printed: unknown[] = [];
    const [warn, error] = [console.warn, console.error];
    console.warn = console.error = (...a: unknown[]) => void printed.push(a);
    try {
      await withStore(async (store, dir) => {
        const running = gate();
        const waiting = gate();
        const a = await addPost(store, 1, running);
        const b = await addPost(store, 2, waiting);
        await until(() => running.asked.length === 1, "the first download to begin");
        const other = new FieldStore(dir);
        const after = gate();
        after.go();
        const c = await addPost(other, 3, after);
        store.close();
        assert.deepEqual(running.stopped, [V(1)], "the running download is stopped");
        running.go();
        waiting.go();
        await until(() => !!videoOf(other, c.card.id, 3), "a later post of another store");
        assert.deepEqual(waiting.asked, [], "the waiting one is not started");
        assert.equal(videoOf(store, a.card.id, 1), undefined);
        assert.equal(videoOf(store, b.card.id, 2), undefined);
        assert.deepEqual(mp4s(dir).filter((n) => !n.includes("x-3.mp4")), []);
        other.close();
      });
    } finally {
      console.warn = warn;
      console.error = error;
    }
    assert.deepEqual(printed, []);
  });
});
