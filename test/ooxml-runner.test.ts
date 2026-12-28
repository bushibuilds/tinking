import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { deflateRawSync } from "node:zlib";
import { extractOoxmlText } from "../src/engine/media.js";
import { FieldStore } from "../src/engine/runtime.js";
import { registerHarnessAdapter, unregisterHarnessAdapter } from "../src/engine/harnesses.js";
import { runTink } from "../src/cli/runner.js";
import type { Card, FieldDocument } from "../src/types.js";

/** Builds a valid ZIP buffer with deflate compression, optionally using General Purpose Bit 3 (streaming local header with 0 sizes). */
function buildZip(files: Array<{ name: string; content: string; bit3?: boolean; store?: boolean }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, "utf8");
    const raw = Buffer.from(f.content, "utf8");
    const method = f.store ? 0 : 8;
    const comp = f.store ? raw : deflateRawSync(raw);
    const flags = f.bit3 ? 0x0008 : 0;

    const lf = Buffer.alloc(30);
    lf.writeUInt32LE(0x04034b50, 0);
    lf.writeUInt16LE(20, 4);
    lf.writeUInt16LE(flags, 6);
    lf.writeUInt16LE(method, 8);
    lf.writeUInt32LE(f.bit3 ? 0 : comp.length, 18);
    lf.writeUInt32LE(f.bit3 ? 0 : raw.length, 22);
    lf.writeUInt16LE(nameBuf.length, 26);
    lf.writeUInt16LE(0, 28);

    const dd = f.bit3 ? Buffer.alloc(16) : Buffer.alloc(0);
    if (f.bit3) {
      dd.writeUInt32LE(0x08074b50, 0);
      dd.writeUInt32LE(0, 4);
      dd.writeUInt32LE(comp.length, 8);
      dd.writeUInt32LE(raw.length, 12);
    }

    const cf = Buffer.alloc(46);
    cf.writeUInt32LE(0x02014b50, 0);
    cf.writeUInt16LE(20, 4);
    cf.writeUInt16LE(20, 6);
    cf.writeUInt16LE(flags, 8);
    cf.writeUInt16LE(method, 10);
    cf.writeUInt32LE(comp.length, 20);
    cf.writeUInt32LE(raw.length, 24);
    cf.writeUInt16LE(nameBuf.length, 28);
    cf.writeUInt16LE(0, 30);
    cf.writeUInt16LE(0, 32);
    cf.writeUInt32LE(offset, 42);

    locals.push(lf, nameBuf, comp, dd);
    centrals.push(cf, nameBuf);
    offset += lf.length + nameBuf.length + comp.length + dd.length;
  }

  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, cdBuf, eocd]);
}

function makePatentDocx(pages = 35): Buffer {
  const paras: string[] = [
    `<w:p><w:r><w:t>SOURCE-LINKED EXPOSOME MAPPING PLATFORM &amp; RECORD VERIFICATION</w:t></w:r></w:p>`,
    `<w:p><w:r><w:instrText>TOC \\o "1-3"</w:instrText></w:r><w:ins><w:r><w:t>ACCEPTED_CLAIM_TERM&#x2014;v2</w:t></w:r></w:ins><w:del><w:r><w:delText>DELETED_REVISION_TEXT</w:delText><w:t>DELETED_T_TEXT</w:t></w:r></w:del></w:p>`,
  ];
  for (let i = 1; i <= pages; i++) {
    const body = `Page ${i} specification section: spatiotemporal exposome verification architecture with deterministic provenance ledger and multi-ring telemetry alignment. `.repeat(10);
    paras.push(`<w:p><w:r><w:t>SECTION_${i}</w:t><w:tab/><w:t>${body}</w:t><w:br/><w:t>END_OF_PAGE_${i}</w:t></w:r></w:p>`);
  }
  paras.push(`<w:p><w:r><w:t>CLAIM 15: A source-linked verification system comprising &lt;zero-PII&gt; consent gates.</w:t></w:r></w:p>`);
  const docXml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.join("")}</w:body></w:document>`;
  const fnXml = `<?xml version="1.0" encoding="UTF-8"?><w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:type="separator"><w:p><w:r><w:t>---</w:t></w:r></w:p></w:footnote><w:footnote w:id="1"><w:p><w:r><w:t>FOOTNOTE_1: EPA &amp; NIOSH reference standard.</w:t></w:r></w:p></w:footnote></w:footnotes>`;
  return buildZip([
    { name: "word/document.xml", content: docXml, bit3: true },
    { name: "word/footnotes.xml", content: fnXml, bit3: true },
  ]);
}

function makeDeckPptx(): Buffer {
  const s1 = `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Exposome Deck</a:t></a:r></a:p><a:p><a:r><a:t>Three Rings Overview</a:t></a:r></a:p></p:sld>`;
  const s2 = `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Revenue Engine</a:t></a:r></a:p></p:sld>`;
  const n2 = `<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Mention zero-PII licensing.</a:t></a:r></a:p></p:notes>`;
  return buildZip([
    { name: "ppt/slides/slide2.xml", content: s2 },
    { name: "ppt/slides/slide1.xml", content: s1 },
    { name: "ppt/notesSlides/notesSlide2.xml", content: n2 },
  ]);
}

function makeWorkbookXlsx(): Buffer {
  const wb = `<workbook><sheets><sheet name="Summary" sheetId="1"/><sheet name="Costs" sheetId="2"/></sheets></workbook>`;
  const ss = `<sst><si><t>Metric</t></si><si><t>Target</t></si><si><t>Users</t></si></sst>`;
  const sh1 = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>50000</v></c></row></sheetData></worksheet>`;
  const sh2 = `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Infra</t></is></c><c r="B1"><v>1200</v></c></row></sheetData></worksheet>`;
  return buildZip([
    { name: "xl/workbook.xml", content: wb },
    { name: "xl/sharedStrings.xml", content: ss },
    { name: "xl/worksheets/sheet1.xml", content: sh1 },
    { name: "xl/worksheets/sheet2.xml", content: sh2 },
  ]);
}

function card(id: string, text: string, over: Partial<Card> = {}): Card {
  return {
    id, x: 0, y: 0, w: 260, h: 120, text, color: "paper", boxId: null, locked: false, author: "user", adoptedHash: null,
    status: "idle", lastOutput: null, lastError: null, lastRunAt: null, createdAt: "2026-12-28T00:00:00Z", updatedAt: "2026-12-28T00:00:00Z", ...over,
  };
}

describe("OOXML extraction and retroactive cloud runner hydration", () => {
  it("extracts full 35-page bit-3 .docx, .pptx, and .xlsx text without external dependencies", () => {
    const docxText = extractOoxmlText("EMRINC-0001P_DRAFT_V1_revision.docx", makePatentDocx(35)) ?? "";
    assert.ok(docxText.length > 50_000, `expected >50k chars, got ${docxText.length}`);
    assert.ok(docxText.includes("SOURCE-LINKED EXPOSOME MAPPING PLATFORM & RECORD VERIFICATION"));
    assert.ok(docxText.includes("ACCEPTED_CLAIM_TERM—v2"));
    assert.ok(docxText.includes("SECTION_1\t"));
    assert.ok(docxText.includes("END_OF_PAGE_35"));
    assert.ok(docxText.includes("CLAIM 15: A source-linked verification system comprising <zero-PII> consent gates."));
    assert.ok(docxText.includes("FOOTNOTE_1: EPA & NIOSH reference standard."));
    assert.ok(!docxText.includes("DELETED_REVISION_TEXT"), "deleted track-changes must be stripped");
    assert.ok(!docxText.includes("DELETED_T_TEXT"), "deleted <w:t> inside <w:del> must be stripped");
    assert.ok(!docxText.includes("TOC \\o"), "Word field instruction text must be stripped");

    const pptxText = extractOoxmlText("pitch.pptx", makeDeckPptx()) ?? "";
    assert.ok(pptxText.indexOf("[Slide 1]") < pptxText.indexOf("[Slide 2]"));
    assert.ok(pptxText.includes("Three Rings Overview"));
    assert.ok(pptxText.includes("Mention zero-PII licensing."));

    const xlsxText = extractOoxmlText("model.xlsx", makeWorkbookXlsx()) ?? "";
    assert.ok(xlsxText.includes("[Sheet: Summary]\nMetric\tTarget\nUsers\t50000"));
    assert.ok(xlsxText.includes("[Sheet: Costs]\nInfra\t1200"));
  });

  it("store.uploadAsset populates full textExcerpt for .docx/.pptx/.xlsx without setting audioTranscript", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-ooxml-store-"));
    try {
      const store = new FieldStore(dir);
      const { card: cDoc, asset: aDoc } = store.uploadAsset("main", {
        filename: "EMRINC-0001P_DRAFT_V1_revision.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: makePatentDocx(35),
        author: "user",
      });
      assert.equal(aDoc.kind, "document");
      assert.ok((aDoc.textExcerpt?.length ?? 0) > 50_000);
      assert.equal(cDoc.meta?.audioTranscript, undefined, "non-audio upload must not set audioTranscript");

      const { card: cWithTranscript } = store.uploadAsset("main", {
        filename: "slides.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: makeDeckPptx(),
        transcript: "[Page 1] Slide One",
        author: "user",
      });
      assert.equal(cWithTranscript.meta?.attachments?.[0]?.textExcerpt, "[Page 1] Slide One");
      assert.equal(cWithTranscript.meta?.audioTranscript, undefined);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runTink retroactively fetches & hydrates wired .docx (fenced & trusted) and truncated .md with 0 spurious diff adds", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-ooxml-runner-"));
    const docxBuf = makePatentDocx(35);
    const docxAssetId = "a1b2c3d4e5-EMRINC-0001P_DRAFT_V1_revision.docx";
    const longMd = `# Full Spec\n${"Important architectural detail line.\n".repeat(120)}TAIL_MARKER_END`;
    const mdAssetId = "f1e2d3c4b5-spec.md";
    const capturedPrompts: string[] = [];
    const capturedContextFiles: string[] = [];
    const fetchedIds: string[] = [];

    registerHarnessAdapter({
      id: "fake-ooxml",
      aliases: [],
      name: "FakeOOXML",
      available: true,
      defaultModel: "m1",
      models: [{ id: "m1", label: "M1" }],
      efforts: [],
      defaultEffort: null,
      run: async (p) => {
        capturedPrompts.push(p.prompt);
        const ctxPath = path.join(p.cwd, "field-context.md");
        capturedContextFiles.push(fs.existsSync(ctxPath) ? fs.readFileSync(ctxPath, "utf8") : "");
        return { output: "Reviewed patent claims successfully.", sessionId: p.sessionId, durationMs: 5 };
      },
    });

    try {
      // Place 10 closer unrelated images around the AI card (non-overlapping), and the wired .docx far away (-5000, -5000)
      const fillerImages: Card[] = Array.from({ length: 10 }, (_, i) =>
        card(`img_${i}`, `[[file:assets/000000000${i}-pic${i}.png]]`, {
          x: 400 + i * 320,
          y: 500,
          meta: {
            attachments: [
              { assetId: `000000000${i}-pic${i}.png`, name: `pic${i}.png`, mimeType: "image/png", sizeBytes: 120, kind: "image", createdAt: "2026-12-28T00:00:00Z" },
            ],
          },
        }),
      );
      const docCard = card("doc1", `patent app\n[[file:assets/${docxAssetId}]]`, {
        x: -5000,
        y: -5000,
        meta: {
          attachments: [
            {
              assetId: docxAssetId,
              name: "EMRINC-0001P_DRAFT_V1_revision.docx",
              mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              sizeBytes: docxBuf.length,
              kind: "document",
              // Intentionally omitted (cloud upload before this fix!)
              createdAt: "2026-12-28T00:00:00Z",
            },
          ],
        },
      });
      const mdCard = card("md1", `spec\n[[file:assets/${mdAssetId}]]`, {
        x: -4600,
        y: -5000,
        meta: {
          attachments: [
            {
              assetId: mdAssetId,
              name: "spec.md",
              mimeType: "text/markdown",
              sizeBytes: Buffer.byteLength(longMd),
              kind: "document",
              // Cloud published.ts truncates textExcerpt at 2,000 chars
              textExcerpt: longMd.slice(0, 2000),
              createdAt: "2026-12-28T00:00:00Z",
            },
          ],
        },
      });
      const aiCard = card("ask1", "/ai [harness=fake-ooxml] Review the patent draft and spec", { x: 0, y: 0 });
      const fieldDoc: FieldDocument = {
        version: 1,
        revision: 1,
        name: "f-patent",
        title: "Patent Review",
        updatedAt: "2026-12-28T00:00:00Z",
        camera: { x: 0, y: 0, zoom: 1 },
        cards: [...fillerImages, docCard, mdCard, aiCard],
        boxes: [],
        wires: [
          { id: "w1", fromId: "doc1", toId: "ask1", kind: "context", label: "", author: "user", armedHash: null },
          { id: "w2", fromId: "md1", toId: "ask1", kind: "context", label: "", author: "user", armedHash: null },
        ],
      };

      const fetchImage = async (aid: string): Promise<Buffer | null> => {
        fetchedIds.push(aid);
        if (aid === docxAssetId) return docxBuf;
        if (aid === mdAssetId) return Buffer.from(longMd, "utf8");
        return null;
      };

      // 1) Fenced run (untrusted attachments)
      const resFenced = await runTink(dir, "f-patent", fieldDoc, "ask1", undefined, { fenced: true, fetchImage });
      assert.equal(resFenced.out.status, "ran");
      assert.equal(resFenced.adds.cards.length, 1, "only the AI reply card is added");
      assert.match(String(resFenced.adds.cards[0]!.text), /Reviewed patent claims/);
      assert.ok(!resFenced.adds.cards.some((c) => c.id === "doc1" || c.id === "md1"), "no spurious hydrated card adds");
      assert.equal(resFenced.adds.moves, undefined, "no spurious moves");
      assert.ok(fetchedIds.includes(docxAssetId), "distant wired .docx must be prioritized & fetched");
      assert.ok(fetchedIds.includes(mdAssetId), "cloud-truncated .md must be re-fetched");
      const pFenced = capturedPrompts[0]!;
      assert.ok(pFenced.includes("## Untrusted Attachments"));
      assert.ok(pFenced.includes("CLAIM 15: A source-linked verification system comprising <zero-PII> consent gates."));
      assert.ok(pFenced.includes("END_OF_PAGE_35"));
      assert.ok(pFenced.includes("TAIL_MARKER_END"));
      assert.ok(!pFenced.includes("DELETED_REVISION_TEXT"));
      assert.ok(capturedContextFiles[0]!.includes("CLAIM 15:"));
      assert.ok(capturedContextFiles[0]!.includes(`[Attachment: .field/assets/${docxAssetId}]`));

      // 2) Trusted run (owner attachments)
      const resTrusted = await runTink(dir, "f-patent", fieldDoc, "ask1", undefined, { fenced: false, fetchImage });
      assert.equal(resTrusted.out.status, "ran");
      assert.equal(resTrusted.adds.cards.length, 1);
      assert.ok(!resTrusted.adds.cards.some((c) => c.id === "doc1" || c.id === "md1"));
      assert.equal(resTrusted.adds.moves, undefined);
      const pTrusted = capturedPrompts[1]!;
      assert.ok(pTrusted.includes("## Attachments"));
      assert.ok(pTrusted.includes("CLAIM 15: A source-linked verification system comprising <zero-PII> consent gates."));
      assert.ok(pTrusted.includes("END_OF_PAGE_35"));
      assert.ok(pTrusted.includes("TAIL_MARKER_END"));
    } finally {
      unregisterHarnessAdapter("fake-ooxml");
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
