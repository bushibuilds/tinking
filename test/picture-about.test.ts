// A file keeps the name it was uploaded with (originalName), and a picture the words written into it
// (about): EXIF, IPTC, XMP, PNG text. Never where or with what it was taken. Hand-made bytes only.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/runtime.js";
import { storeAssetBuffer } from "../src/engine/media.js";
import { originalFilename, pictureAbout } from "../src/engine/picture-about.js";
import { parsePublished } from "../src/engine/published.js";

const enc = (s: string) => new TextEncoder().encode(s);
const cat = (...parts: Array<Uint8Array | number[]>): Uint8Array => {
  const out: number[] = [];
  for (const p of parts) out.push(...p);
  return new Uint8Array(out);
};
const be16 = (n: number) => [n >> 8, n & 255];
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, n >> 8];
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const utf16 = (s: string) => [...s].flatMap((ch) => le16(ch.charCodeAt(0))).concat([0, 0]);

/** A little-endian TIFF block: ImageDescription, Artist, XPTitle, XPKeywords, and a GPS pointer. */
function tiff(): Uint8Array {
  const desc = [...enc("Harbour at dusk"), 0];
  const artist = [...enc("Jane Q Example"), 0];
  const title = utf16("Évening boats");
  const keys = utf16("boats;sea");
  const n = 5;
  const dataAt = 8 + 2 + n * 12 + 4;
  const blobs = [desc, artist, title, keys];
  const offs: number[] = [];
  let o = dataAt;
  for (const b of blobs) (offs.push(o), (o += b.length));
  const entry = (tag: number, type: number, count: number, val: number) => [...le16(tag), ...le16(type), ...le32(count), ...le32(val)];
  return cat(
    [0x49, 0x49, 42, 0], le32(8), le16(n),
    entry(0x010e, 2, desc.length, offs[0]!),
    entry(0x013b, 2, artist.length, offs[1]!),
    entry(0x8825, 4, 1, 9999), // GPS: never followed
    entry(0x9c9b, 1, title.length, offs[2]!),
    entry(0x9c9e, 1, keys.length, offs[3]!),
    le32(0), ...blobs,
  );
}

const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" photoshop:City="Secret Town">
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Night &amp; fog</rdf:li></rdf:Alt></dc:title>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">Two boats &lt;moored&gt;</rdf:li></rdf:Alt></dc:description>
<dc:subject><rdf:Bag><rdf:li>harbour</rdf:li><rdf:li>night</rdf:li></rdf:Bag></dc:subject>
</rdf:Description></rdf:RDF></x:xmpmeta>`;

function iptcBlock(): Uint8Array {
  const ds = (set: number, s: string) => [0x1c, 2, set, ...be16(enc(s).length), ...enc(s)];
  const data = [...ds(105, "Harbour headline"), ...ds(25, "kw-one"), ...ds(25, "kw-two"), ...ds(90, "Secret City"), ...ds(120, "A caption")];
  const res = [...enc("8BIM"), ...be16(0x0404), 0, 0, ...be32(data.length), ...data, ...(data.length & 1 ? [0] : [])];
  return cat(enc("Photoshop 3.0\0"), res);
}

const seg = (marker: number, body: Uint8Array) => cat([0xff, marker], be16(body.length + 2), body);

function jpeg(): Uint8Array {
  return cat(
    [0xff, 0xd8],
    seg(0xe0, cat(enc("JFIF\0"), [1, 1, 0, 0, 1, 0, 1, 0, 0])),
    seg(0xe1, cat(enc("Exif\0\0"), tiff())),
    seg(0xe1, cat(enc("http://ns.adobe.com/xap/1.0/\0"), enc(XMP))),
    seg(0xed, iptcBlock()),
    [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9],
  );
}

function png(): Uint8Array {
  const chunk = (type: string, data: Uint8Array | number[]) => cat(be32(data.length), enc(type), data, [0, 0, 0, 0]);
  return cat(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    chunk("tEXt", cat(enc("Title\0"), [0x43, 0x61, 0x66, 0xe9])), // "Café" in Latin-1
    chunk("tEXt", enc("Author\0Someone Private")),
    chunk("tEXt", enc("Location\0Somewhere")),
    chunk("iTXt", cat(enc("Description\0"), [0, 0], enc("en\0\0"), enc("Ünïcode description"))),
    chunk("IDAT", [1, 2, 3]),
    chunk("IEND", []),
  );
}

function webp(): Uint8Array {
  const x = enc(XMP);
  const pad = x.length & 1 ? [0] : [];
  const body = cat(enc("WEBP"), enc("VP8 "), le32(2), [0, 0], enc("XMP "), le32(x.length), x, pad);
  return cat(enc("RIFF"), le32(body.length), body);
}

describe("a picture's own words (about)", () => {
  it("JPEG: EXIF description and XP title/keywords, XMP dc:*, IPTC headline/keywords/caption; no artist, no place", () => {
    const a = pictureAbout(jpeg());
    for (const want of ["Harbour at dusk", "Évening boats", "boats, sea", "Night & fog", "Two boats <moored>", "harbour, night", "Harbour headline", "A caption", "kw-one, kw-two"]) {
      assert.ok(a.includes(want), `${want} in ${a}`);
    }
    for (const never of ["Jane", "Secret", "Town", "City"]) assert.ok(!a.includes(never), `${never} not in ${a}`);
    assert.ok(a.length <= 500);
    assert.ok(!/[\x00-\x1f]/.test(a), "one plain line");
  });

  it("PNG: tEXt/iTXt Title and Description only", () => {
    assert.equal(pictureAbout(png()), "Café · Ünïcode description");
  });

  it("WebP: XMP chunk", () => {
    assert.equal(pictureAbout(webp()), "Night & fog · Two boats <moored> · harbour, night");
  });

  it("HEIC-like: the EXIF block and XMP packet found by their marks", () => {
    const heic = cat(be32(24), enc("ftypheic"), [0, 0, 0, 0], enc("mif1heic"), enc("mdat"), [0, 0, 0, 6], enc("Exif\0\0"), tiff(), enc(XMP));
    const a = pictureAbout(heic);
    assert.ok(a.startsWith("Harbour at dusk · Évening boats"), a);
    assert.ok(a.includes("Night & fog"));
  });

  it("de-duplicates, drops what a camera writes by itself, and caps at 500", () => {
    const desc = (s: string) => {
      const d = [...enc(s), 0];
      return cat([0x4d, 0x4d, 0, 42], be32(8), be16(1), be16(0x010e), be16(2), be32(d.length), be32(26), be32(0), d);
    };
    const j = (s: string) => cat([0xff, 0xd8], seg(0xe1, cat(enc("Exif\0\0"), desc(s))), seg(0xe1, cat(enc("Exif\0\0"), desc(s))));
    assert.equal(pictureAbout(j("Same words")), "Same words");
    assert.equal(pictureAbout(j("OLYMPUS DIGITAL CAMERA")), "");
    assert.equal(pictureAbout(j("x".repeat(2000))).length, 500);
  });

  it("never throws on broken or hostile bytes, and gives nothing for files that are not pictures", () => {
    const whole = [jpeg(), png(), webp()];
    for (const f of whole) for (let cut = 0; cut < f.length; cut += 7) assert.equal(typeof pictureAbout(f.subarray(0, cut)), "string");
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 255);
    for (let k = 0; k < 300; k++) {
      const f = whole[k % 3]!.slice();
      for (let n = 0; n < 12; n++) f[rnd() * 3 % f.length] = rnd();
      assert.equal(typeof pictureAbout(f), "string");
    }
    // A directory that claims 65,535 entries and offsets far past the end.
    assert.equal(pictureAbout(cat([0xff, 0xd8], seg(0xe1, cat(enc("Exif\0\0"), [0x49, 0x49, 42, 0], le32(8), [0xff, 0xff], new Array(40).fill(0xff))))), "");
    // A PNG chunk that claims 4 GB.
    assert.equal(pictureAbout(cat([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10], [0xff, 0xff, 0xff, 0xff], enc("tEXt"))), "");
    assert.equal(pictureAbout(enc("just text")), "");
    assert.equal(pictureAbout(new Uint8Array(0)), "");
  });
});

describe("the name a file was uploaded with (originalName)", () => {
  it("keeps Unicode and spaces; last part only, control characters out, NFC, at most 255", () => {
    assert.equal(originalFilename("Résumé final (2).pdf"), "Résumé final (2).pdf");
    assert.equal(originalFilename("C:\\Users\\x\\写真 1.jpg"), "写真 1.jpg");
    assert.equal(originalFilename("../../etc/pa\u0000ss\nwd"), "passwd");
    assert.equal(originalFilename("Cafe\u0301.txt"), "Café.txt");
    assert.equal(originalFilename(`${"😀".repeat(200)}.png`)!.length <= 255, true);
    assert.ok(!/[\ud800-\udbff]$/.test(originalFilename("a".repeat(254) + "😀")!), "never half a character");
    for (const none of ["", "..", "/", "\u0001", 5, null]) assert.equal(originalFilename(none), undefined);
  });

  it("is kept on every upload beside the plain name and id; a picture's words go in about", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-orig-"));
    try {
      const a = storeAssetBuffer(dir, "Mon été à Paris.jpg", "image/jpeg", Buffer.from(jpeg()));
      assert.equal(a.name, "Mon_t_Paris.jpg");
      assert.match(a.assetId, /^[0-9a-f]{10}-Mon_t_Paris\.jpg$/);
      assert.equal(a.originalName, "Mon été à Paris.jpg");
      assert.ok(a.about?.includes("Harbour at dusk"));
      const doc = storeAssetBuffer(dir, "notes v2.txt", "text/plain", Buffer.from("hello"));
      assert.equal(doc.originalName, "notes v2.txt");
      assert.equal(doc.about, undefined, "only pictures have words read from them");

      // The store's upload (the app's, the page's and the MCP tools' path) and an attach by path.
      const store = new FieldStore(dir);
      store.putCard("f", { id: "c1", text: "hi" });
      const { asset } = store.uploadAsset("f", { filename: "Ünïcode name.png", mimeType: "image/png", buffer: Buffer.from(png()), author: "user" });
      assert.equal(asset.originalName, "Ünïcode name.png");
      assert.equal(asset.about, "Café · Ünïcode description");
      const p = path.join(dir, "my file ✓.txt");
      fs.writeFileSync(p, "x");
      const card = store.attachFile("f", { filePath: p, author: "user" } as Parameters<FieldStore["attachFile"]>[1]);
      assert.equal(card.meta?.attachments?.at(-1)?.originalName, "my file ✓.txt");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("an imported Field keeps both, checked; a published one keeps the label but not the hidden words", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-orig-imp-"));
    try {
      const store = new FieldStore(dir);
      const att = { assetId: "0123456789-x.png", name: "x.png", mimeType: "image/png", sizeBytes: 64, kind: "image", createdAt: "2026-12-08T00:00:00.000Z" };
      const raw = JSON.stringify({
        version: 1, name: "imp", boxes: [], wires: [],
        cards: [
          { id: "a", x: 0, y: 0, w: 200, h: 100, text: "A", meta: { attachments: [{ ...att, originalName: "dir/Été\u0007.png", about: "line\none\u0000" }] } },
          { id: "b", x: 0, y: 200, w: 200, h: 100, text: "B", meta: { attachments: [{ ...att, originalName: 42, about: { x: 1 } }] } },
        ],
      });
      const { doc } = store.importField(raw, "imp");
      const [a, b] = doc.cards.map((c) => c.meta!.attachments![0]!);
      assert.equal(a!.originalName, "Été.png");
      assert.equal(a!.about, "line one");
      assert.equal(b!.originalName, undefined);
      assert.equal(b!.about, undefined);
      const pub = parsePublished({ published: 1, name: "p", title: "P", boxes: [], wires: [], cards: [{ id: "a", x: 0, y: 0, w: 200, h: 100, text: "A", color: "paper", meta: { attachments: [{ ...att, originalName: "Été.png", about: "secret words" }] } }] });
      const pa = pub.cards[0]!.meta!.attachments![0]! as unknown as Record<string, unknown>;
      assert.equal(pa.originalName, "Été.png");
      assert.equal(pa.about, undefined);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
