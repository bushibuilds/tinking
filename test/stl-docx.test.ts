import { describe, it } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { GLB_REFUSED, parse3dModel, parseStlMeshes } from "../src/ui/glb-viewer.js";
import { extractOfficePagesFromZip, isOfficeAttachment } from "../src/ui/wave3-cards.js";
import { has3dModelMedia, isFramelessMediaTink } from "../src/ui/render.js";
import { effectiveCardWidth } from "../src/ui/spatial-index.js";
import { sanitizeFilename } from "../src/engine/media.js";
import type { AttachmentItem, Card } from "../src/types.js";

function buildBinaryStl(
  header: string,
  tris: Array<{
    n?: [number, number, number];
    a: [number, number, number];
    b: [number, number, number];
    c: [number, number, number];
    attr?: number;
  }>,
): ArrayBuffer {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const bytes = new Uint8Array(buf);
  const hBytes = Buffer.from(header, "ascii");
  bytes.set(hBytes.subarray(0, 80), 0);
  const dv = new DataView(buf);
  dv.setUint32(80, tris.length, true);
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i]!;
    const off = 84 + i * 50;
    const n = t.n ?? [0, 0, 0];
    dv.setFloat32(off, n[0], true);
    dv.setFloat32(off + 4, n[1], true);
    dv.setFloat32(off + 8, n[2], true);
    dv.setFloat32(off + 12, t.a[0], true);
    dv.setFloat32(off + 16, t.a[1], true);
    dv.setFloat32(off + 20, t.a[2], true);
    dv.setFloat32(off + 24, t.b[0], true);
    dv.setFloat32(off + 28, t.b[1], true);
    dv.setFloat32(off + 32, t.b[2], true);
    dv.setFloat32(off + 36, t.c[0], true);
    dv.setFloat32(off + 40, t.c[1], true);
    dv.setFloat32(off + 44, t.c[2], true);
    dv.setUint16(off + 48, t.attr ?? 0, true);
  }
  return buf;
}

function buildZip(files: Record<string, Buffer | string>): ArrayBuffer {
  const locals: Buffer[] = [];
  const cds: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, "utf8");
    const raw = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    const comp = zlib.deflateRawSync(raw);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    locals.push(local, comp);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cds.push(cd);

    offset += local.length + comp.length;
  }
  const cdBuf = Buffer.concat(cds);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  const full = Buffer.concat([...locals, cdBuf, eocd]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

describe("3D STL parser (binary + ASCII + bomb resistance)", () => {
  it("parses binary STL whose 80-byte header starts with 'solid Body' (SolidWorks/CAD convention)", () => {
    const buf = buildBinaryStl("solid Body                                                                      ", [
      { a: [0, 0, 0], b: [20, 0, 0], c: [0, 10, 40] },
      { a: [20, 0, 0], b: [20, 10, 40], c: [0, 10, 40], attr: 0x801f },
    ]);
    const model = parse3dModel(buf, "Body.STL");
    assert.equal(model.format, "stl");
    assert.equal(model.triCount, 2);
    assert.deepEqual(model.dims, [20, 10, 40]);
    assert.equal(model.prims.length, 1);
    assert.equal(model.prims[0]!.vertexCount, 6);
    // Per-face color detected because attr bit 15 was set on triangle 2
    assert.ok(model.prims[0]!.colors !== null);
    // Normals recomputed cleanly when stored normal was (0,0,0)
    const nLen = Math.hypot(model.prims[0]!.normals[0]!, model.prims[0]!.normals[1]!, model.prims[0]!.normals[2]!);
    assert.ok(Math.abs(nLen - 1) < 1e-4);
  });

  it("parses ASCII STL meshes and converts CAD Z-up to WebGL Y-up", () => {
    const ascii = [
      "solid MedicalNozzle",
      "  facet normal 0 0 1",
      "    outer loop",
      "      vertex 0 0 0",
      "      vertex 10 0 0",
      "      vertex 0 0 30",
      "    endloop",
      "  endfacet",
      "endsolid MedicalNozzle",
    ].join("\n");
    const ab = new TextEncoder().encode(ascii).buffer;
    const prims = parseStlMeshes(ab);
    assert.equal(prims.length, 1);
    assert.equal(prims[0]!.vertexCount, 3);
    // Normalized coords stay inside [-1, 1]
    for (let i = 0; i < prims[0]!.positions.length; i++) {
      assert.ok(Math.abs(prims[0]!.positions[i]!) <= 1.001);
    }
  });

  it("refuses hostile/corrupt STL bombs immediately with GLB_REFUSED", () => {
    // 84-byte binary STL claiming 150M triangles
    const bomb = new ArrayBuffer(84);
    new DataView(bomb).setUint32(80, 150_000_000, true);
    assert.throws(() => parseStlMeshes(bomb), (e: Error) => e.message === GLB_REFUSED);

    // Binary STL with NaN vertex
    const nanStl = buildBinaryStl("nan", [{ a: [NaN, 0, 0], b: [1, 0, 0], c: [0, 1, 0] }]);
    assert.throws(() => parseStlMeshes(nanStl), (e: Error) => e.message === GLB_REFUSED);

    // Random garbage
    const junk = new TextEncoder().encode("not an stl file at all 1234567890").buffer;
    assert.throws(() => parseStlMeshes(junk), (e: Error) => e.message === GLB_REFUSED);
  });
});

describe("Rich .docx inline rendering & retroactive Opensource Medical card detection", () => {
  it("extracts headings, numbered steps, tables, and embedded images from .docx archives", async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b w:val="1"/><w:sz w:val="32"/></w:rPr><w:t>UNMC/UNL Asthma Device</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Inspect all parts for defects.</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Apply teflon tape</w:t></w:r><w:r><w:t> to threads.</w:t></w:r></w:p>
    <w:p><w:r><a:blip r:embed="rId6"/></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Part</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Material</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Body</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>ABS</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:body>
</w:document>`;
    const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`;
    const numXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>`;
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const zipAb = buildZip({
      "word/document.xml": docXml,
      "word/_rels/document.xml.rels": relsXml,
      "word/numbering.xml": numXml,
      "word/media/image1.png": fakePng,
    });

    const pages = await extractOfficePagesFromZip(zipAb, "Assembly_User_Instruction.docx");
    assert.equal(pages.length, 1);
    const blocks = pages[0]!.blocks!;
    assert.ok(blocks.some((b) => b.kind === "h" && b.center && b.text === "UNMC/UNL Asthma Device"));
    assert.ok(blocks.some((b) => b.kind === "li" && b.bullet === "1." && b.text === "Inspect all parts for defects."));
    assert.ok(blocks.some((b) => b.kind === "li" && b.bullet === "2." && b.html?.includes("<strong>Apply teflon tape</strong>")));
    assert.ok(blocks.some((b) => b.kind === "img" && Boolean(b.blobUrl)));
    assert.ok(blocks.some((b) => b.kind === "tbl" && b.rows?.length === 2 && b.rows[1]![1] === "ABS"));
  });

  it("recognizes already-uploaded .STL and .docx cards with legacy kind/mime and preserves extensions on long filenames", () => {
    const stlAtt: AttachmentItem = {
      assetId: "f938e14d67-Body.STL",
      name: "Body.STL",
      mimeType: "application/octet-stream",
      sizeBytes: 1655784,
      kind: "file",
      originalName: "Body.STL",
      createdAt: "2026-12-30T00:00:00.000Z",
    };
    const stlCard: Card = {
      id: "card_stl",
      text: "**Body.STL**\n[[file:assets/f938e14d67-Body.STL]]",
      x: 0, y: 0, w: 272, h: 134, boxId: null, color: "sky", locked: false,
      author: "user", adoptedHash: null, status: "idle", lastOutput: null, lastError: null, lastRunAt: null,
      createdAt: "2026-12-30T00:00:00.000Z", updatedAt: "2026-12-30T00:00:00.000Z",
      meta: { attachments: [stlAtt] },
    };
    assert.equal(has3dModelMedia(stlCard), true);
    assert.equal(isFramelessMediaTink(stlCard), true);
    assert.equal(effectiveCardWidth(stlCard), 320);

    const docxAtt: AttachmentItem = {
      assetId: "05ba69c7f7-Assembly_User_Instruction.docx",
      name: "Assembly_User_Instruction.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 128512,
      kind: "document",
      originalName: "Assembly & User Instruction.docx",
      createdAt: "2026-12-30T00:00:00.000Z",
    };
    const docxCard: Card = {
      ...stlCard,
      id: "card_docx",
      text: "**Assembly_User_Instruction.docx**\n[[file:assets/05ba69c7f7-Assembly_User_Instruction.docx]]",
      meta: { attachments: [docxAtt] },
    };
    assert.equal(isOfficeAttachment(docxAtt), true);
    assert.equal(effectiveCardWidth(docxCard), 410);

    // Long filename (>80 chars) preserves .docx and .stl extension
    const longDocx = sanitizeFilename("Very_Long_OpenSource_Medical_Device_Assembly_Specification_Document_2026_Revision_Final_v9.docx");
    assert.ok(longDocx.length <= 80);
    assert.ok(longDocx.endsWith(".docx"), longDocx);
    const longStl = sanitizeFilename("Very_Long_OpenSource_Medical_Device_Outlet_Nozzle_18_to_50_PSI_Threaded_Adapter_Part_v9.STL");
    assert.ok(longStl.length <= 80);
    assert.ok(longStl.endsWith(".STL"), longStl);
  });
});
