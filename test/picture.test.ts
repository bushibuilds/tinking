import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fieldPictureSvg } from "../src/engine/picture.js";
import { parsePublished, type PublishedField } from "../src/engine/published.js";

const HOSTILE = ['"><script>alert(1)</script>', "</svg>", "<image href=x>", "javascript:alert(1)"];

/** Balanced tags, starts with <svg, ends with </svg>. */
function wellFormed(svg: string): void {
  assert.ok(svg.startsWith("<svg "), "starts with <svg");
  assert.ok(svg.endsWith("</svg>"), "ends with </svg>");
  const stack: string[] = [];
  for (const m of svg.matchAll(/<(\/?)([a-z]+)\b[^<>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2], `closes ${m[2]}`);
    else stack.push(m[2]!);
  }
  assert.equal(stack.length, 0, "every tag closed");
  assert.equal(svg.replace(/<[^<>]*>/g, ""), "", "nothing but tags");
}

function noForbidden(svg: string): void {
  for (const bad of ["<script", "href", "<text", "<image", "foreignObject", "<style", "url(", "javascript"]) {
    assert.ok(!svg.includes(bad), `no ${bad}`);
  }
}

function field(n: number, text: (i: number) => string): PublishedField {
  const colors = ["paper", "sky", "butter", "sage", "peach", "lavender"];
  return parsePublished({
    published: 1, name: "pic", title: HOSTILE[0],
    boxes: [{ id: "b1", title: HOSTILE[1], x: -40, y: -40, w: 2000, h: 1200, color: "sage" }],
    cards: Array.from({ length: n }, (_, i) => ({
      id: `c${i}`, x: (i % 10) * 300, y: Math.floor(i / 10) * 180, w: 248, h: 120,
      text: text(i), color: colors[i % 6], boxId: i < 10 ? "b1" : null,
    })),
    wires: Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ id: `w${i}`, fromId: `c${i}`, toId: `c${i + 1}`, kind: "flow", label: HOSTILE[0] })),
    strokes: [{ id: "s1", c: "#dc2626", w: 3, pts: [0, 0, 100, 50, 200, 0] }],
  });
}

describe("fieldPictureSvg (proof e)", () => {
  it("is well formed, with nothing from the Field but numbers and colours", () => {
    const p = field(12, (i) => (i === 0 ? `# ${HOSTILE[0]}\n${HOSTILE[1]}` : `${HOSTILE[i % 4]}\n${HOSTILE[(i + 1) % 4]}\nmore`));
    const svg = fieldPictureSvg(p);
    wellFormed(svg);
    noForbidden(svg);
    for (const h of HOSTILE) if (h !== "</svg>") assert.ok(!svg.includes(h), `no ${h}`);
    assert.equal(svg.split("</svg>").length, 2, "one </svg>, its own");
    for (const c of p.cards) for (const line of c.text.split("\n")) if (line.length > 3 && line !== "</svg>") assert.ok(!svg.includes(line), `no text of ${c.id}`);
    assert.ok(svg.includes('width="800" height="600"'));
    assert.ok(svg.includes("#e8f2ff") && svg.includes("#f0ebff"), "the app's light colours");
    assert.ok(svg.includes('fill="rgba(0,0,0,.55)"'), "a heading bar");
    assert.ok(svg.includes('fill="rgba(0,0,0,.16)"'), "line bars");
    assert.ok(svg.includes('stroke="#8b8b85" stroke-width="1.5"'), "wires");
    assert.ok(svg.includes('fill="none" stroke="#15803d" stroke-width="1"'), "boxes: a frame in their colour");
    assert.ok(svg.includes('<polyline points="'), "ink");
    assert.ok(svg.includes('stroke="#dc2626"'), "ink in its own colour");
    assert.ok(svg.includes('rx="6"'), "corner radius 6");
  });

  it("does not copy hostile values even when handed an unchecked Field", () => {
    const raw = {
      published: 1, name: "x", title: "x", wires: [], boxes: [],
      cards: [{ id: "a", x: 0, y: 0, w: 100, h: 60, text: "</svg><script>", color: '"><script>', boxId: null }],
      strokes: [{ id: "s", c: '"/><script>alert(1)</script>', w: 2, pts: [0, 0, 10, 10] }],
    } as unknown as PublishedField;
    const svg = fieldPictureSvg(raw, { width: 400, height: 300 });
    wellFormed(svg);
    noForbidden(svg);
    assert.ok(svg.includes('width="400" height="300"'));
  });

  it("draws a picture Tink grey and a code Tink dark, without bars", () => {
    const p = parsePublished({
      published: 1, name: "x", title: "x", boxes: [], wires: [],
      cards: [
        { id: "pic", x: 0, y: 0, w: 200, h: 150, text: "photo.png", color: "sky", boxId: null,
          meta: { attachments: [{ assetId: "0123456789-photo.png", name: "photo.png", mimeType: "image/png", sizeBytes: 5, kind: "image" }] } },
        { id: "code", x: 300, y: 0, w: 200, h: 150, text: "```ts\nconst a = 1;\n```", color: "paper", boxId: null },
      ],
    });
    const svg = fieldPictureSvg(p);
    wellFormed(svg);
    assert.ok(svg.includes('fill="#d6d5cf"'));
    assert.ok(svg.includes('fill="#1e1e1c"'));
    assert.ok(!svg.includes("rgba(0,0,0,.16)"), "no bars");
  });

  it("a 60-Tink Field is under 12 KB", () => {
    const svg = fieldPictureSvg(field(60, (i) => `Tink number ${i} with a line\nand a second line that is longer than the first\nthird\nfourth\nfifth`));
    wellFormed(svg);
    const bytes = Buffer.byteLength(svg);
    console.log(`60-Tink picture: ${bytes} bytes`);
    assert.ok(bytes < 12 * 1024, `${bytes} bytes`);
  });

  it("an empty Field gives a valid empty picture", () => {
    const svg = fieldPictureSvg(parsePublished({ published: 1, name: "e", title: "", cards: [], boxes: [], wires: [] }));
    wellFormed(svg);
    assert.equal(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"></svg>');
  });

  it("fits the content with a 6% margin", () => {
    const p = parsePublished({ published: 1, name: "e", title: "", boxes: [], wires: [],
      cards: [{ id: "a", x: 1000, y: 1000, w: 400, h: 300, text: "", color: "paper", boxId: null }] });
    const svg = fieldPictureSvg(p);
    assert.ok(svg.includes('<rect x="48" y="36" width="704" height="528" rx="6"/>'), svg);
  });
});
