// A 3D file (.glb) of a few hundred bytes must never hold or crash the tab of whoever opens the thought (M1).
// The two hostile files are the security review's own (a 12-level tree of nodes that all point at the next,
// and an accessor that says 150 million rows over 36 bytes); a real model still draws.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildTinkMascotGlb, GLB_REFUSED, parseGlbMeshes } from "../src/ui/glb-viewer.js";

function glb(levels: number, fan = 8, count = 3, extra: Record<string, unknown> = {}): ArrayBuffer {
  const nodes: unknown[] = [];
  for (let i = 0; i < levels; i++) nodes.push({ children: Array(fan).fill(i + 1) });
  nodes.push({ mesh: 0 });
  const bin = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const json = {
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count, type: "VEC3" }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }],
    ...extra,
  };
  let j = Buffer.from(JSON.stringify(json));
  j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
  const b = Buffer.from(bin.buffer);
  const out = Buffer.alloc(12 + 8 + j.length + 8 + b.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(j.length, 12); out.writeUInt32LE(0x4e4f534a, 16); j.copy(out, 20);
  out.writeUInt32LE(b.length, 20 + j.length); out.writeUInt32LE(0x004e4942, 24 + j.length); b.copy(out, 28 + j.length);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

const refused = (buf: ArrayBuffer) => {
  const t0 = performance.now();
  assert.throws(() => parseGlbMeshes(buf), (e: Error) => e.message === GLB_REFUSED);
  return performance.now() - t0;
};

describe("a hostile .glb is refused at once, a real one draws (M1)", () => {
  it("a tree of nodes reached by 8^12 paths (768 bytes): refused, after a bounded number of visits", () => {
    const bomb = glb(12);
    assert.ok(bomb.byteLength < 1000, `${bomb.byteLength} bytes`);
    assert.ok(refused(bomb) < 2000);
  });

  it("an accessor of 150 million rows over 36 bytes (380 bytes): refused before anything is made", () => {
    const big = glb(0, 8, 150_000_000);
    assert.ok(big.byteLength < 400, `${big.byteLength} bytes`);
    assert.ok(refused(big) < 100);
  });

  it("a buffer view past the file's bytes, a stride shorter than a row, a count that is not a whole number: refused", () => {
    refused(glb(0, 8, 3, { bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 1 << 30 }] }));
    refused(glb(0, 8, 3, { bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36, byteStride: 4 }] }));
    refused(glb(0, 8, 2.5));
    refused(glb(0, 8, -3));
  });

  it("a small honest tree still draws each path, and the mascot still draws", () => {
    assert.equal(parseGlbMeshes(glb(2, 2)).length, 4);
    const prims = parseGlbMeshes(buildTinkMascotGlb().slice().buffer as ArrayBuffer);
    assert.ok(prims.length > 0 && prims.every((p) => p.vertexCount > 0));
  });
});
