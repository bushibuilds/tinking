import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { compileSubgraph, FieldStore, filterCommands, matchCommand, parseCard } from "../src/engine/index.js";
import {
  buildCitationStrings,
  extractReadableArticleText,
  isEmbedAudioUrl,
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
