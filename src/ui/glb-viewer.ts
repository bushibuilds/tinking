import type { AttachmentItem } from "../types.js";

interface GlbDrawPrim {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array | null;
  uvs: Float32Array | null;
  baseColor: [number, number, number, number];
  texBytes: Uint8Array | null;
  texMime: string;
  vertexCount: number;
}

type Mat4 = Float32Array;

function mat4Identity(): Mat4 {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4]!, b1 = b[c * 4 + 1]!, b2 = b[c * 4 + 2]!, b3 = b[c * 4 + 3]!;
    out[c * 4] = a[0]! * b0 + a[4]! * b1 + a[8]! * b2 + a[12]! * b3;
    out[c * 4 + 1] = a[1]! * b0 + a[5]! * b1 + a[9]! * b2 + a[13]! * b3;
    out[c * 4 + 2] = a[2]! * b0 + a[6]! * b1 + a[10]! * b2 + a[14]! * b3;
    out[c * 4 + 3] = a[3]! * b0 + a[7]! * b1 + a[11]! * b2 + a[15]! * b3;
  }
  return out;
}

function mat4FromTrs(t?: number[], q?: number[], s?: number[]): Mat4 {
  const [qx, qy, qz, qw] = q && q.length === 4 ? [q[0]!, q[1]!, q[2]!, q[3]!] : [0, 0, 0, 1];
  const [sx, sy, sz] = s && s.length === 3 ? [s[0]!, s[1]!, s[2]!] : [1, 1, 1];
  const [tx, ty, tz] = t && t.length === 3 ? [t[0]!, t[1]!, t[2]!] : [0, 0, 0];
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  const m = new Float32Array(16);
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[12] = tx;
  m[13] = ty;
  m[14] = tz;
  m[15] = 1;
  return m;
}

function mat4Perspective(fovyRad: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovyRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(0.1, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4Orbit(yaw: number, pitch: number, dist: number): Mat4 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const ry = mat4Identity();
  ry[0] = cy; ry[2] = -sy; ry[8] = sy; ry[10] = cy;
  const rx = mat4Identity();
  rx[5] = cp; rx[6] = sp; rx[9] = -sp; rx[10] = cp;
  const tr = mat4Identity();
  tr[14] = -dist;
  return mat4Mul(tr, mat4Mul(rx, ry));
}

const COMP_BYTES: Record<number, number> = {
  5120: 1, // BYTE
  5121: 1, // UBYTE
  5122: 2, // SHORT
  5123: 2, // USHORT
  5125: 4, // UINT
  5126: 4, // FLOAT
};
const TYPE_COUNTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
};

/**
 * What a .glb may ask of the page, whoever made it: a file of a few hundred bytes must never hold or crash the tab.
 * Every count is checked against the bytes that carry it, each node is visited at most a fixed number of times in
 * all, and the vertices drawn are capped. Past any of these the file is refused (GLB_REFUSED).
 */
export const GLB_LIMITS = { bytes: 25 * 1024 * 1024, vertices: 2_000_000, prims: 4096, visits: 10_000 } as const;
export const GLB_REFUSED = "This 3D file can't be shown.";
const refuse = (): never => {
  throw new Error(GLB_REFUSED);
};

/**
 * Zero-dependency binary glTF 2.0 (.glb) triangle mesh extractor.
 */
export function parseGlbMeshes(buf: ArrayBuffer): GlbDrawPrim[] {
  if (buf.byteLength < 20) throw new Error("Invalid .glb header");
  if (buf.byteLength > GLB_LIMITS.bytes) refuse();
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("Not a binary .glb file");

  let offset = 12;
  let json: any = null;
  let binChunk: Uint8Array | null = null;
  while (offset + 8 <= buf.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (offset + chunkLen > buf.byteLength) break;
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, offset, chunkLen)));
    } else if (chunkType === 0x004e4942) {
      binChunk = new Uint8Array(buf, offset, chunkLen);
    }
    offset += chunkLen;
  }
  if (!json || !Array.isArray(json.meshes)) return [];
  const bin = binChunk || new Uint8Array(0);

  // Each accessor is read once, and only when its rows lie inside its buffer view, inside the file's bytes.
  const accRead = new Map<number, { data: Float32Array; comps: number; count: number } | null>();
  const readAcc = (accIdx: number | undefined): { data: Float32Array; comps: number; count: number } | null => {
    if (accIdx === undefined) return null;
    if (!accRead.has(accIdx)) accRead.set(accIdx, readAccOnce(accIdx));
    return accRead.get(accIdx)!;
  };
  const readAccOnce = (accIdx: number): { data: Float32Array; comps: number; count: number } | null => {
    if (!json.accessors?.[accIdx]) return null;
    const acc = json.accessors[accIdx];
    const bv = json.bufferViews?.[acc.bufferView ?? -1];
    if (!bv) return null;
    const comps = TYPE_COUNTS[acc.type] || 1;
    const cBytes = COMP_BYTES[acc.componentType] || 4;
    const stride = bv.byteStride || comps * cBytes;
    const count = acc.count || 0;
    const bvStart = bv.byteOffset || 0, bvLen = bv.byteLength || 0, accOff = acc.byteOffset || 0;
    const nums = [count, stride, bvStart, bvLen, accOff];
    if (nums.some((n) => !Number.isSafeInteger(n) || n < 0) || stride < comps * cBytes || stride > 255) refuse();
    if (bvStart + bvLen > bin.byteLength || (count > 0 && accOff + (count - 1) * stride + comps * cBytes > bvLen)) refuse();
    const base = bvStart + accOff;
    const out = new Float32Array(count * comps);
    const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    for (let i = 0; i < count; i++) {
      const row = base + i * stride;
      for (let k = 0; k < comps; k++) {
        const p = row + k * cBytes;
        if (p + cBytes > bin.byteLength) continue;
        let v = 0;
        if (acc.componentType === 5126) v = view.getFloat32(p, true);
        else if (acc.componentType === 5123) v = acc.normalized ? view.getUint16(p, true) / 65535 : view.getUint16(p, true);
        else if (acc.componentType === 5125) v = view.getUint32(p, true);
        else if (acc.componentType === 5121) v = acc.normalized !== false ? view.getUint8(p) / 255 : view.getUint8(p);
        else if (acc.componentType === 5122) v = acc.normalized ? view.getInt16(p, true) / 32767 : view.getInt16(p, true);
        else if (acc.componentType === 5120) v = acc.normalized ? view.getInt8(p) / 127 : view.getInt8(p);
        out[i * comps + k] = v;
      }
    }
    return { data: out, comps, count };
  };

  const prims: GlbDrawPrim[] = [];
  let vertices = 0, visits = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const visitMesh = (meshIdx: number, worldMat: Mat4) => {
    const mesh = json.meshes[meshIdx];
    if (!mesh?.primitives) return;
    for (const prim of mesh.primitives) {
      if (prim.mode !== undefined && prim.mode !== 4) continue; // TRIANGLES only
      const posAcc = readAcc(prim.attributes?.POSITION);
      if (!posAcc || posAcc.count === 0) continue;
      const normAcc = readAcc(prim.attributes?.NORMAL);
      const colAcc = readAcc(prim.attributes?.COLOR_0);
      const uvAcc = readAcc(prim.attributes?.TEXCOORD_0);
      const idxAcc = prim.indices !== undefined ? readAcc(prim.indices) : null;

      const triVertCount = idxAcc ? idxAcc.count : posAcc.count;
      if (triVertCount < 3) continue;
      if ((vertices += triVertCount) > GLB_LIMITS.vertices || prims.length >= GLB_LIMITS.prims) refuse();

      const positions = new Float32Array(triVertCount * 3);
      const normals = new Float32Array(triVertCount * 3);
      const colors = colAcc ? new Float32Array(triVertCount * 3) : null;
      const uvs = uvAcc ? new Float32Array(triVertCount * 2) : null;

      for (let i = 0; i < triVertCount; i++) {
        const vi = idxAcc ? Math.trunc(idxAcc.data[i]!) : i;
        const px = posAcc.data[vi * 3] || 0;
        const py = posAcc.data[vi * 3 + 1] || 0;
        const pz = posAcc.data[vi * 3 + 2] || 0;
        const wx = worldMat[0]! * px + worldMat[4]! * py + worldMat[8]! * pz + worldMat[12]!;
        const wy = worldMat[1]! * px + worldMat[5]! * py + worldMat[9]! * pz + worldMat[13]!;
        const wz = worldMat[2]! * px + worldMat[6]! * py + worldMat[10]! * pz + worldMat[14]!;
        positions[i * 3] = wx;
        positions[i * 3 + 1] = wy;
        positions[i * 3 + 2] = wz;
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;

        if (normAcc) {
          const nx = normAcc.data[vi * 3] || 0;
          const ny = normAcc.data[vi * 3 + 1] || 0;
          const nz = normAcc.data[vi * 3 + 2] || 0;
          const tnx = worldMat[0]! * nx + worldMat[4]! * ny + worldMat[8]! * nz;
          const tny = worldMat[1]! * nx + worldMat[5]! * ny + worldMat[9]! * nz;
          const tnz = worldMat[2]! * nx + worldMat[6]! * ny + worldMat[10]! * nz;
          const len = Math.hypot(tnx, tny, tnz) || 1;
          normals[i * 3] = tnx / len;
          normals[i * 3 + 1] = tny / len;
          normals[i * 3 + 2] = tnz / len;
        }
        if (colors && colAcc) {
          const cs = colAcc.comps;
          colors[i * 3] = colAcc.data[vi * cs] ?? 1;
          colors[i * 3 + 1] = colAcc.data[vi * cs + 1] ?? 1;
          colors[i * 3 + 2] = colAcc.data[vi * cs + 2] ?? 1;
        }
        if (uvs && uvAcc) {
          uvs[i * 2] = uvAcc.data[vi * 2] ?? 0;
          uvs[i * 2 + 1] = uvAcc.data[vi * 2 + 1] ?? 0;
        }
      }

      if (!normAcc) {
        for (let i = 0; i + 2 < triVertCount; i += 3) {
          const ax = positions[i * 3]!, ay = positions[i * 3 + 1]!, az = positions[i * 3 + 2]!;
          const bx = positions[(i + 1) * 3]!, by = positions[(i + 1) * 3 + 1]!, bz = positions[(i + 1) * 3 + 2]!;
          const cx = positions[(i + 2) * 3]!, cy = positions[(i + 2) * 3 + 1]!, cz = positions[(i + 2) * 3 + 2]!;
          const ux = bx - ax, uy = by - ay, uz = bz - az;
          const vx = cx - ax, vy = cy - ay, vz = cz - az;
          let nx = uy * vz - uz * vy;
          let ny = uz * vx - ux * vz;
          let nz = ux * vy - uy * vx;
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len; ny /= len; nz /= len;
          for (let k = 0; k < 3; k++) {
            normals[(i + k) * 3] = nx;
            normals[(i + k) * 3 + 1] = ny;
            normals[(i + k) * 3 + 2] = nz;
          }
        }
      }

      const mat = prim.material !== undefined ? json.materials?.[prim.material] : null;
      const pbr = mat?.pbrMetallicRoughness;
      const bf = pbr?.baseColorFactor;
      const baseColor: [number, number, number, number] =
        Array.isArray(bf) && bf.length >= 4
          ? [bf[0], bf[1], bf[2], bf[3]]
          : [0.92, 0.91, 0.88, 1];

      let texBytes: Uint8Array | null = null;
      let texMime = "image/png";
      const texIdx = pbr?.baseColorTexture?.index;
      const imgIdx = texIdx !== undefined ? json.textures?.[texIdx]?.source : undefined;
      const imgDef = imgIdx !== undefined ? json.images?.[imgIdx] : undefined;
      if (imgDef?.bufferView !== undefined && json.bufferViews?.[imgDef.bufferView]) {
        const bv = json.bufferViews[imgDef.bufferView];
        const off = bv.byteOffset || 0;
        const len = bv.byteLength || 0;
        if (off + len <= bin.byteLength) {
          texBytes = bin.slice(off, off + len);
          texMime = imgDef.mimeType || "image/png";
        }
      }

      prims.push({ positions, normals, colors, uvs, baseColor, texBytes, texMime, vertexCount: triVertCount });
    }
  };

  const nodes = Array.isArray(json.nodes) ? json.nodes : [];
  const visitNode = (nodeIdx: number, parentMat: Mat4, depth: number) => {
    if (depth > 32 || !nodes[nodeIdx]) return;
    // A node reached by many paths is drawn once per path: the paths in all are capped.
    if (++visits > GLB_LIMITS.visits) refuse();
    const n = nodes[nodeIdx];
    const local = Array.isArray(n.matrix) && n.matrix.length === 16
      ? new Float32Array(n.matrix)
      : mat4FromTrs(n.translation, n.rotation, n.scale);
    const world = mat4Mul(parentMat, local);
    if (typeof n.mesh === "number") visitMesh(n.mesh, world);
    if (Array.isArray(n.children)) {
      for (const ch of n.children) visitNode(ch, world, depth + 1);
    }
  };

  const sceneIdx = typeof json.scene === "number" ? json.scene : 0;
  const rootNodes = json.scenes?.[sceneIdx]?.nodes;
  if (Array.isArray(rootNodes) && rootNodes.length > 0) {
    for (const rn of rootNodes) visitNode(rn, mat4Identity(), 0);
  } else {
    for (let m = 0; m < json.meshes.length; m++) visitMesh(m, mat4Identity());
  }

  // Normalize bounding box to center (0,0,0) and unit radius
  if (prims.length > 0 && Number.isFinite(minX)) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const span = Math.max(0.0001, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
    const inv = 1 / span;
    for (const p of prims) {
      for (let i = 0; i < p.vertexCount; i++) {
        p.positions[i * 3] = (p.positions[i * 3]! - cx) * inv;
        p.positions[i * 3 + 1] = (p.positions[i * 3 + 1]! - cy) * inv;
        p.positions[i * 3 + 2] = (p.positions[i * 3 + 2]! - cz) * inv;
      }
    }
  }
  return prims;
}

/**
 * Generates Tink himself as a standards-compliant binary glTF 2.0 (.glb) buffer —
 * round matte-ink body, warm cream eyes, stubby arms/feet, antenna, and golden 4-point star!
 */
export function buildTinkMascotGlb(): Uint8Array {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    na: [number, number, number],
    nb: [number, number, number],
    nc: [number, number, number],
    rgb: [number, number, number],
  ) => {
    pos.push(...a, ...b, ...c);
    norm.push(...na, ...nb, ...nc);
    col.push(...rgb, ...rgb, ...rgb);
  };

  const addEllipsoid = (
    cx: number, cy: number, cz: number,
    rx: number, ry: number, rz: number,
    rgb: [number, number, number],
    stacks = 16, slices = 24,
  ) => {
    const pt = (u: number, v: number): [[number, number, number], [number, number, number]] => {
      const su = Math.sin(u), cu = Math.cos(u);
      const sv = Math.sin(v), cv = Math.cos(v);
      const nx = su * cv, ny = cu, nz = su * sv;
      const len = Math.hypot(nx / rx, ny / ry, nz / rz) || 1;
      return [
        [cx + rx * nx, cy + ry * ny, cz + rz * nz],
        [nx / rx / len, ny / ry / len, nz / rz / len],
      ];
    };
    for (let i = 0; i < stacks; i++) {
      const u0 = (i / stacks) * Math.PI;
      const u1 = ((i + 1) / stacks) * Math.PI;
      for (let j = 0; j < slices; j++) {
        const v0 = (j / slices) * Math.PI * 2;
        const v1 = ((j + 1) / slices) * Math.PI * 2;
        const [p00, n00] = pt(u0, v0);
        const [p10, n10] = pt(u1, v0);
        const [p11, n11] = pt(u1, v1);
        const [p01, n01] = pt(u0, v1);
        pushTri(p00, p10, p11, n00, n10, n11, rgb);
        pushTri(p00, p11, p01, n00, n11, n01, rgb);
      }
    }
  };

  const INK: [number, number, number] = [0.13, 0.13, 0.12];
  const CREAM: [number, number, number] = [0.98, 0.97, 0.93];
  const GOLD: [number, number, number] = [0.96, 0.65, 0.11];

  // Body + limbs + antenna stem
  addEllipsoid(0, -0.08, 0, 0.62, 0.68, 0.56, INK, 18, 28);
  addEllipsoid(-0.63, -0.1, 0.04, 0.13, 0.24, 0.13, INK, 10, 14);
  addEllipsoid(0.63, -0.1, 0.04, 0.13, 0.24, 0.13, INK, 10, 14);
  addEllipsoid(-0.24, -0.76, 0.08, 0.16, 0.11, 0.22, INK, 10, 14);
  addEllipsoid(0.24, -0.76, 0.08, 0.16, 0.11, 0.22, INK, 10, 14);
  addEllipsoid(0, 0.68, 0, 0.045, 0.16, 0.045, INK, 8, 10);

  // Cream eyes + dark pupils
  addEllipsoid(-0.2, 0.06, 0.51, 0.13, 0.18, 0.07, CREAM, 12, 16);
  addEllipsoid(0.2, 0.06, 0.51, 0.13, 0.18, 0.07, CREAM, 12, 16);
  addEllipsoid(-0.18, 0.06, 0.57, 0.055, 0.08, 0.03, INK, 8, 12);
  addEllipsoid(0.18, 0.06, 0.57, 0.055, 0.08, 0.03, INK, 8, 12);

  // Golden 4-point eureka star on antenna!
  const sy = 0.95;
  const starPts = 8;
  for (let i = 0; i < starPts; i++) {
    const a0 = (i / starPts) * Math.PI * 2;
    const a1 = ((i + 1) / starPts) * Math.PI * 2;
    const r0 = i % 2 === 0 ? 0.24 : 0.085;
    const r1 = (i + 1) % 2 === 0 ? 0.24 : 0.085;
    const p0: [number, number, number] = [Math.cos(a0) * r0, sy + Math.sin(a0) * r0, 0];
    const p1: [number, number, number] = [Math.cos(a1) * r1, sy + Math.sin(a1) * r1, 0];
    const front: [number, number, number] = [0, sy, 0.07];
    const back: [number, number, number] = [0, sy, -0.07];
    pushTri(front, p0, p1, [0, 0, 1], [0, 0, 1], [0, 0, 1], GOLD);
    pushTri(back, p1, p0, [0, 0, -1], [0, 0, -1], [0, 0, -1], GOLD);
  }

  const vCount = pos.length / 3;
  const posF = new Float32Array(pos);
  const normF = new Float32Array(norm);
  const colF = new Float32Array(col);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < vCount; i++) {
    const x = posF[i * 3]!, y = posF[i * 3 + 1]!, z = posF[i * 3 + 2]!;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  const bLen = posF.byteLength + normF.byteLength + colF.byteLength;
  const gltf = {
    asset: { version: "2.0", generator: "Tinking" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Tink" }],
    buffers: [{ byteLength: bLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posF.byteLength, target: 34962 },
      { buffer: 0, byteOffset: posF.byteLength, byteLength: normF.byteLength, target: 34962 },
      { buffer: 0, byteOffset: posF.byteLength + normF.byteLength, byteLength: colF.byteLength, target: 34962 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vCount, type: "VEC3", min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
      { bufferView: 1, componentType: 5126, count: vCount, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: vCount, type: "VEC3" },
    ],
    meshes: [
      {
        name: "TinkMesh",
        primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, mode: 4 }],
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonLen = jsonRaw.byteLength + jsonPad;
  const binPad = (4 - (bLen % 4)) % 4;
  const binLen = bLen + binPad;
  const totalLen = 12 + 8 + jsonLen + 8 + binLen;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonRaw, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonRaw.byteLength + i] = 0x20;

  const binStart = 20 + jsonLen;
  dv.setUint32(binStart, binLen, true);
  dv.setUint32(binStart + 4, 0x004e4942, true);
  const payloadStart = binStart + 8;
  out.set(new Uint8Array(posF.buffer), payloadStart);
  out.set(new Uint8Array(normF.buffer), payloadStart + posF.byteLength);
  out.set(new Uint8Array(colF.buffer), payloadStart + posF.byteLength + normF.byteLength);
  return out;
}

const VS_SRC = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUv;
uniform mat4 uProj;
uniform mat4 uView;
out vec3 vNorm;
out vec3 vViewPos;
out vec3 vCol;
out vec2 vUv;
void main() {
  vec4 vp = uView * vec4(aPos, 1.0);
  vViewPos = vp.xyz;
  vNorm = mat3(uView) * aNorm;
  vCol = aCol;
  vUv = aUv;
  gl_Position = uProj * vp;
}`;

const FS_SRC = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec3 vViewPos;
in vec3 vCol;
in vec2 vUv;
uniform vec4 uBaseColor;
uniform int uHasTex;
uniform sampler2D uTex;
out vec4 fragColor;
void main() {
  vec3 N = normalize(vNorm);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  vec3 L1 = normalize(vec3(0.55, 0.78, 0.65));
  vec3 L2 = normalize(vec3(-0.65, 0.25, 0.45));
  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0) * 0.35;
  float hemi = 0.36 + 0.22 * (N.y * 0.5 + 0.5);
  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.22;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.16;
  vec4 texC = uHasTex == 1 ? texture(uTex, vUv) : vec4(1.0);
  vec3 albedo = uBaseColor.rgb * vCol * texC.rgb;
  vec3 lit = albedo * (hemi + diff1 * 0.72 + diff2) + vec3(spec + rim);
  float outA = clamp(uBaseColor.a * texC.a, 0.0, 1.0);
  fragColor = vec4(pow(clamp(lit, 0.0, 1.4), vec3(0.95)) * outA, outA);
}`;

const parsedGlbCache = new Map<string, GlbDrawPrim[]>();

/** The viewer's own look, put on the page the first time a model is drawn (the app's page does not carry it). */
const GLB_CSS = `.fw-glb-canvas{display:block;width:100%;height:100%;background:transparent!important;filter:drop-shadow(0 10px 16px rgba(0,0,0,.2))}:root[data-theme=dark] .fw-glb-canvas{filter:drop-shadow(0 12px 20px rgba(0,0,0,.55))}.fw-glb-hud{position:absolute;top:4px;left:6px;right:6px;display:flex;align-items:center;justify-content:flex-start;gap:5px;pointer-events:none;opacity:0;transition:opacity .14s ease;z-index:4}.field-card:hover .fw-glb-hud,.field-card.selected .fw-glb-hud{opacity:1}.fw-glb-badge{pointer-events:auto;font-family:var(--font-mono);font-size:10px;font-weight:700;padding:2.5px 8px;border-radius:999px;background:rgba(24,24,22,.74);color:#f6f5f0;backdrop-filter:blur(4px);cursor:grab;user-select:none}.fw-glb-badge:active{cursor:grabbing}.fw-glb-spin-btn{pointer-events:auto;border:1px solid rgba(255,255,255,.22);background:rgba(24,24,22,.74);color:#f6f5f0;border-radius:999px;padding:2.5px 8px;font-family:var(--font-mono);font-size:10px;font-weight:700;cursor:pointer}.fw-glb-spin-btn.active{background:var(--accent);border-color:var(--accent)}`;
let styled = false;

export function renderGlbModelSegment(
  att: AttachmentItem,
  assetUrl: string | null,
  cardId?: string,
): HTMLElement {
  if (!styled) document.head.append(Object.assign(document.createElement("style"), { textContent: GLB_CSS })), (styled = true);
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-glb-card";

  const stage = document.createElement("div");
  stage.className = "fw-glb-stage";
  stage.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement | null)?.closest("[data-card-drag]")) return;
    e.stopPropagation();
  });

  const canvas = document.createElement("canvas");
  canvas.className = "fw-glb-canvas";
  canvas.width = 560;
  canvas.height = 440;
  stage.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "fw-glb-hud";
  const badge = document.createElement("span");
  badge.className = "fw-glb-badge";
  const cleanName = (att.originalName || att.name).replace(/\.(?:glb|gltf)$/i, "");
  if (cardId) {
    badge.dataset.cardDrag = cardId;
    badge.textContent = `⠿ 3D · ${cleanName}`;
    badge.title = "Drag to move the 3D model";
  } else {
    badge.textContent = `3D · ${cleanName}`;
  }
  const spinBtn = document.createElement("button");
  spinBtn.type = "button";
  spinBtn.className = "fw-glb-spin-btn active";
  spinBtn.textContent = "⟳ Spin";
  spinBtn.title = "Toggle turntable spin (drag model to orbit)";
  hud.append(badge, spinBtn);
  stage.appendChild(hud);

  const statusEl = document.createElement("div");
  statusEl.className = "fw-glb-status";
  statusEl.textContent = assetUrl ? "Loading 3D model…" : "Tinking.... loading 3D file";
  stage.appendChild(statusEl);
  wrap.appendChild(stage);

  if (!assetUrl) return wrap;

  let autoSpin = true;
  let yaw = 0.42;
  let pitch = 0.18;
  let dist = 2.35;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let rafId: number | null = null;
  let disposed = false;

  spinBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    autoSpin = !autoSpin;
    spinBtn.classList.toggle("active", autoSpin);
  });

  canvas.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * 0.012;
    pitch = Math.max(-1.35, Math.min(1.35, pitch + (e.clientY - lastY) * 0.012));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  const bootGl = (prims: GlbDrawPrim[]) => {
    if (disposed) return;
    if (prims.length === 0) {
      statusEl.textContent = "Empty .glb mesh";
      return;
    }
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
    if (!gl) {
      statusEl.textContent = "3D model ready (WebGL2 disabled in this view)";
      return;
    }
    statusEl.remove();

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    const vs = compile(gl.VERTEX_SHADER, VS_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FS_SRC);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    const uProj = gl.getUniformLocation(prog, "uProj");
    const uView = gl.getUniformLocation(prog, "uView");
    const uBaseColor = gl.getUniformLocation(prog, "uBaseColor");
    const uHasTex = gl.getUniformLocation(prog, "uHasTex");

    const gpuPrims = prims.map((p) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);

      const mkBuf = (loc: number, data: Float32Array, size: number) => {
        const b = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        return b;
      };
      const bufs = [mkBuf(0, p.positions, 3), mkBuf(1, p.normals, 3)];
      if (p.colors) bufs.push(mkBuf(2, p.colors, 3));
      else {
        gl.disableVertexAttribArray(2);
        gl.vertexAttrib3f(2, 1, 1, 1);
      }
      if (p.uvs) bufs.push(mkBuf(3, p.uvs, 2));
      else {
        gl.disableVertexAttribArray(3);
        gl.vertexAttrib2f(3, 0, 0);
      }
      gl.bindVertexArray(null);

      let tex: WebGLTexture | null = null;
      let texReady = false;
      if (p.texBytes && typeof createImageBitmap === "function") {
        void createImageBitmap(new Blob([p.texBytes as unknown as BlobPart], { type: p.texMime }))
          .then((bmp) => {
            if (disposed) { bmp.close(); return; }
            tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            bmp.close();
            texReady = true;
          })
          .catch(() => {});
      }
      return { vao, bufs, count: p.vertexCount, baseColor: p.baseColor, getTex: () => (texReady ? tex : null) };
    });

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let prevT = performance.now();
    // A model that is off screen, or still and already drawn, costs nothing.
    let onScreen = true;
    let drawn = "";
    const watcher = new IntersectionObserver((es) => { onScreen = es[es.length - 1]!.isIntersecting; });
    watcher.observe(canvas);
    const tick = (now: number) => {
      if (!canvas.isConnected) {
        watcher.disconnect();
        disposed = true;
        for (const gp of gpuPrims) {
          gl.deleteVertexArray(gp.vao);
          for (const b of gp.bufs) gl.deleteBuffer(b);
          const t = gp.getTex();
          if (t) gl.deleteTexture(t);
        }
        gl.deleteProgram(prog);
        return;
      }
      const dt = Math.min(0.08, (now - prevT) / 1000);
      prevT = now;
      if (!onScreen || document.hidden) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      if (autoSpin && !dragging) yaw += dt * 0.72;
      const state = `${yaw},${pitch},${dist},${canvas.clientWidth},${canvas.clientHeight},${gpuPrims.filter((g) => g.getTex()).length}`;
      if (state === drawn) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      drawn = state;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.max(180, Math.round((canvas.clientWidth || 280) * dpr));
      const ch = Math.max(150, Math.round((canvas.clientHeight || 220) * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.useProgram(prog);
      gl.uniformMatrix4fv(uProj, false, mat4Perspective(0.68, canvas.width / canvas.height, 0.1, 20));
      gl.uniformMatrix4fv(uView, false, mat4Orbit(yaw, pitch, dist));

      for (const gp of gpuPrims) {
        gl.bindVertexArray(gp.vao);
        gl.uniform4fv(uBaseColor, gp.baseColor);
        const t = gp.getTex();
        if (t) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.uniform1i(uHasTex, 1);
        } else {
          gl.uniform1i(uHasTex, 0);
        }
        gl.drawArrays(gl.TRIANGLES, 0, gp.count);
      }
      gl.bindVertexArray(null);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    void rafId;
  };

  const hit = parsedGlbCache.get(att.assetId);
  if (!hit && att.sizeBytes > GLB_LIMITS.bytes) {
    statusEl.textContent = GLB_REFUSED;
  } else if (hit) {
    window.requestAnimationFrame(() => bootGl(hit));
  } else {
    void fetch(assetUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((ab) => {
        const prims = parseGlbMeshes(ab);
        parsedGlbCache.set(att.assetId, prims);
        bootGl(prims);
      })
      .catch((err) => {
        const m = err instanceof Error ? err.message : "";
        statusEl.textContent = /^HTTP /.test(m) ? `Could not load 3D model (${m})` : GLB_REFUSED;
      });
  }

  return wrap;
}
