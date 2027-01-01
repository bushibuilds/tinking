import type { AttachmentItem } from "../types.js";

export interface GlbDrawPrim {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array | null;
  uvs: Float32Array | null;
  baseColor: [number, number, number, number];
  texBytes: Uint8Array | null;
  texMime: string;
  vertexCount: number;
}

export interface Parsed3dModel {
  prims: GlbDrawPrim[];
  format: "glb" | "stl";
  triCount: number;
  dims?: [number, number, number];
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

function isLikelyAsciiStlBody(sample: Uint8Array): boolean {
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) return false;
  }
  const txt = new TextDecoder("ascii", { fatal: false }).decode(sample);
  return /\bfacet\b[\s\S]*\bvertex\b/i.test(txt);
}

function computeFaceNormal(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): [number, number, number] {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function normalizeStlPrim(
  positions: Float32Array,
  normals: Float32Array,
  colors: Float32Array | null,
  vertexCount: number,
  minX: number, maxX: number,
  minY: number, maxY: number,
  minZ: number, maxZ: number,
  dims: [number, number, number],
  trueTriCount?: number,
): Parsed3dModel {
  if (vertexCount < 3 || !Number.isFinite(minX)) refuse();
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const span = Math.max(0.0001, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5);
  const inv = 1 / span;
  for (let i = 0; i < vertexCount; i++) {
    positions[i * 3] = (positions[i * 3]! - cx) * inv;
    positions[i * 3 + 1] = (positions[i * 3 + 1]! - cy) * inv;
    positions[i * 3 + 2] = (positions[i * 3 + 2]! - cz) * inv;
  }
  const prim: GlbDrawPrim = {
    positions,
    normals,
    colors,
    uvs: null,
    baseColor: colors ? [1, 1, 1, 1] : [0.86, 0.89, 0.93, 1],
    texBytes: null,
    texMime: "",
    vertexCount,
  };
  return { prims: [prim], format: "stl", triCount: trueTriCount ?? Math.floor(vertexCount / 3), dims };
}

const MOBILE_MAX_STL_TRIS = 24_000;

/**
 * Zero-dependency binary + ASCII STL parser with bomb limits (GLB_LIMITS).
 * Checks binary length BEFORE "solid" header prefix because CAD tools like SolidWorks
 * often write "solid <name>" into the 80-byte binary STL header.
 * Converts CAD Z-up (x, y, z) to WebGL Y-up (x, z, -y) so 3D-printable parts stand upright.
 */
function parseStlModel(buf: ArrayBuffer): Parsed3dModel {
  if (buf.byteLength < 16 || buf.byteLength > GLB_LIMITS.bytes) refuse();
  const dv = new DataView(buf);

  // 1. Check Binary STL first (80-byte header + uint32 triCount + triCount * 50 bytes)
  if (buf.byteLength >= 84) {
    const triCount = dv.getUint32(80, true);
    const expected = 84 + triCount * 50;
    const isBinary =
      triCount > 0 &&
      Number.isSafeInteger(expected) &&
      (expected === buf.byteLength ||
        (buf.byteLength > expected &&
          buf.byteLength <= expected + 512 &&
          !isLikelyAsciiStlBody(new Uint8Array(buf, 84, Math.min(400, buf.byteLength - 84)))));
    if (isBinary) {
      if (triCount * 3 > GLB_LIMITS.vertices) refuse();
      const step = isMobile3d() && triCount > MOBILE_MAX_STL_TRIS ? Math.ceil(triCount / MOBILE_MAX_STL_TRIS) : 1;
      const sampledTris = Math.ceil(triCount / step);
      const vertexCount = sampledTris * 3;
      const positions = new Float32Array(vertexCount * 3);
      const normals = new Float32Array(vertexCount * 3);

      // Detect whether any sampled triangle carries VisCAM/Magics 15-bit per-face color (bit 15 = 1)
      let headerHasMaterial = false;
      const hdrStr = new TextDecoder("ascii", { fatal: false }).decode(new Uint8Array(buf, 0, 80));
      if (/COLOR=|MATERIAL=/i.test(hdrStr)) headerHasMaterial = true;
      let anyFaceColor = false;
      if (!headerHasMaterial) {
        for (let t = 0; t < triCount; t += step) {
          if ((dv.getUint16(84 + t * 50 + 48, true) & 0x8000) !== 0) {
            anyFaceColor = true;
            break;
          }
        }
      }
      const colors = anyFaceColor ? new Float32Array(vertexCount * 3) : null;

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      let rawMinX = Infinity, rawMinY = Infinity, rawMinZ = Infinity;
      let rawMaxX = -Infinity, rawMaxY = -Infinity, rawMaxZ = -Infinity;

      for (let t = 0, out = 0; t < triCount; t++) {
        const off = 84 + t * 50;
        const ax0 = dv.getFloat32(off + 12, true), ay0 = dv.getFloat32(off + 16, true), az0 = dv.getFloat32(off + 20, true);
        const bx0 = dv.getFloat32(off + 24, true), by0 = dv.getFloat32(off + 28, true), bz0 = dv.getFloat32(off + 32, true);
        const cx0 = dv.getFloat32(off + 36, true), cy0 = dv.getFloat32(off + 40, true), cz0 = dv.getFloat32(off + 44, true);
        if (
          !Number.isFinite(ax0) || !Number.isFinite(ay0) || !Number.isFinite(az0) ||
          !Number.isFinite(bx0) || !Number.isFinite(by0) || !Number.isFinite(bz0) ||
          !Number.isFinite(cx0) || !Number.isFinite(cy0) || !Number.isFinite(cz0)
        ) {
          refuse();
        }
        if (ax0 < rawMinX) rawMinX = ax0; if (ax0 > rawMaxX) rawMaxX = ax0;
        if (bx0 < rawMinX) rawMinX = bx0; if (bx0 > rawMaxX) rawMaxX = bx0;
        if (cx0 < rawMinX) rawMinX = cx0; if (cx0 > rawMaxX) rawMaxX = cx0;
        if (ay0 < rawMinY) rawMinY = ay0; if (ay0 > rawMaxY) rawMaxY = ay0;
        if (by0 < rawMinY) rawMinY = by0; if (by0 > rawMaxY) rawMaxY = by0;
        if (cy0 < rawMinY) rawMinY = cy0; if (cy0 > rawMaxY) rawMaxY = cy0;
        if (az0 < rawMinZ) rawMinZ = az0; if (az0 > rawMaxZ) rawMaxZ = az0;
        if (bz0 < rawMinZ) rawMinZ = bz0; if (bz0 > rawMaxZ) rawMaxZ = bz0;
        if (cz0 < rawMinZ) rawMinZ = cz0; if (cz0 > rawMaxZ) rawMaxZ = cz0;

        if (step > 1 && t % step !== 0) continue;

        const fnx = dv.getFloat32(off, true);
        const fny = dv.getFloat32(off + 4, true);
        const fnz = dv.getFloat32(off + 8, true);

        // Z-up (x, y, z) -> WebGL Y-up (x, z, -y)
        const ax = ax0, ay = az0, az = -ay0;
        const bx = bx0, by = bz0, bz = -by0;
        const cx = cx0, cy = cz0, cz = -cy0;

        const base = out * 9;
        out++;
        positions[base] = ax; positions[base + 1] = ay; positions[base + 2] = az;
        positions[base + 3] = bx; positions[base + 4] = by; positions[base + 5] = bz;
        positions[base + 6] = cx; positions[base + 7] = cy; positions[base + 8] = cz;

        if (ax < minX) minX = ax; if (ax > maxX) maxX = ax;
        if (bx < minX) minX = bx; if (bx > maxX) maxX = bx;
        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
        if (ay < minY) minY = ay; if (ay > maxY) maxY = ay;
        if (by < minY) minY = by; if (by > maxY) maxY = by;
        if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
        if (az < minZ) minZ = az; if (az > maxZ) maxZ = az;
        if (bz < minZ) minZ = bz; if (bz > maxZ) maxZ = bz;
        if (cz < minZ) minZ = cz; if (cz > maxZ) maxZ = cz;

        let nx = fnx, ny = fnz, nz = -fny;
        const nLen = Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz) ? Math.hypot(nx, ny, nz) : 0;
        if (nLen > 1e-6) {
          nx /= nLen; ny /= nLen; nz /= nLen;
        } else {
          [nx, ny, nz] = computeFaceNormal(ax, ay, az, bx, by, bz, cx, cy, cz);
        }
        normals[base] = nx; normals[base + 1] = ny; normals[base + 2] = nz;
        normals[base + 3] = nx; normals[base + 4] = ny; normals[base + 5] = nz;
        normals[base + 6] = nx; normals[base + 7] = ny; normals[base + 8] = nz;

        if (colors) {
          const attr = dv.getUint16(off + 48, true);
          let r = 0.86, g = 0.89, b = 0.93;
          if ((attr & 0x8000) !== 0) {
            r = (attr & 31) / 31;
            g = ((attr >> 5) & 31) / 31;
            b = ((attr >> 10) & 31) / 31;
          }
          colors[base] = r; colors[base + 1] = g; colors[base + 2] = b;
          colors[base + 3] = r; colors[base + 4] = g; colors[base + 5] = b;
          colors[base + 6] = r; colors[base + 7] = g; colors[base + 8] = b;
        }
      }
      return normalizeStlPrim(
        positions,
        normals,
        colors,
        vertexCount,
        minX, maxX, minY, maxY, minZ, maxZ,
        [rawMaxX - rawMinX, rawMaxY - rawMinY, rawMaxZ - rawMinZ],
        triCount,
      );
    }
  }

  // 2. ASCII STL: verify no NUL bytes in head & starts with "solid"
  const headBytes = new Uint8Array(buf, 0, Math.min(512, buf.byteLength));
  for (let i = 0; i < headBytes.length; i++) {
    if (headBytes[i] === 0) refuse();
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  const trimmedStart = text.replace(/^\uFEFF?\s+/, "");
  if (!/^solid\b/i.test(trimmedStart)) refuse();

  // Growable typed array avoids giant boxed JS number[] & line.split() string allocations on mobile.
  let bufCoords = new Float32Array(8192 * 3);
  let vLen = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let rawMinX = Infinity, rawMinY = Infinity, rawMinZ = Infinity;
  let rawMaxX = -Infinity, rawMaxY = -Infinity, rawMaxZ = -Infinity;

  // Linear single-pass line scan for `vertex x y z` (no backtracking regex, zero split arrays)
  let pos = 0;
  const len = text.length;
  while (pos < len) {
    let eol = text.indexOf("\n", pos);
    if (eol < 0) eol = len;
    let s = pos;
    let e = eol;
    pos = eol + 1;
    while (s < e && text.charCodeAt(s) <= 32) s++;
    while (e > s && text.charCodeAt(e - 1) <= 32) e--;
    if (e - s < 11) continue;
    const c0 = text.charCodeAt(s);
    if (c0 !== 118 && c0 !== 86) continue; // 'v' or 'V'
    if (text.slice(s, s + 6).toLowerCase() !== "vertex") continue;
    let i = s + 6;
    if (i >= e || text.charCodeAt(i) > 32) continue;
    const nextNum = (): number => {
      while (i < e && text.charCodeAt(i) <= 32) i++;
      const a = i;
      while (i < e && text.charCodeAt(i) > 32) i++;
      return a < i ? Number(text.slice(a, i)) : NaN;
    };
    const x0 = nextNum(), y0 = nextNum(), z0 = nextNum();
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(z0)) refuse();
    if (vLen >= GLB_LIMITS.vertices) refuse();
    if (x0 < rawMinX) rawMinX = x0; if (x0 > rawMaxX) rawMaxX = x0;
    if (y0 < rawMinY) rawMinY = y0; if (y0 > rawMaxY) rawMaxY = y0;
    if (z0 < rawMinZ) rawMinZ = z0; if (z0 > rawMaxZ) rawMaxZ = z0;
    const wx = x0, wy = z0, wz = -y0;
    if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
    if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
    if ((vLen + 1) * 3 > bufCoords.length) {
      const grown = new Float32Array(bufCoords.length * 2);
      grown.set(bufCoords);
      bufCoords = grown;
    }
    const o = vLen * 3;
    bufCoords[o] = wx;
    bufCoords[o + 1] = wy;
    bufCoords[o + 2] = wz;
    vLen++;
  }

  const triCount = Math.floor(vLen / 3);
  if (triCount < 1) refuse();
  const step = isMobile3d() && triCount > MOBILE_MAX_STL_TRIS ? Math.ceil(triCount / MOBILE_MAX_STL_TRIS) : 1;
  const sampledTris = Math.ceil(triCount / step);
  const vertexCount = sampledTris * 3;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  for (let t = 0, out = 0; t < triCount; t += step, out++) {
    const b = t * 9;
    const ob = out * 9;
    const ax = bufCoords[b]!, ay = bufCoords[b + 1]!, az = bufCoords[b + 2]!;
    const bx = bufCoords[b + 3]!, by = bufCoords[b + 4]!, bz = bufCoords[b + 5]!;
    const cx = bufCoords[b + 6]!, cy = bufCoords[b + 7]!, cz = bufCoords[b + 8]!;
    positions[ob] = ax; positions[ob + 1] = ay; positions[ob + 2] = az;
    positions[ob + 3] = bx; positions[ob + 4] = by; positions[ob + 5] = bz;
    positions[ob + 6] = cx; positions[ob + 7] = cy; positions[ob + 8] = cz;
    const [nx, ny, nz] = computeFaceNormal(ax, ay, az, bx, by, bz, cx, cy, cz);
    normals[ob] = nx; normals[ob + 1] = ny; normals[ob + 2] = nz;
    normals[ob + 3] = nx; normals[ob + 4] = ny; normals[ob + 5] = nz;
    normals[ob + 6] = nx; normals[ob + 7] = ny; normals[ob + 8] = nz;
  }
  return normalizeStlPrim(
    positions,
    normals,
    null,
    vertexCount,
    minX, maxX, minY, maxY, minZ, maxZ,
    [rawMaxX - rawMinX, rawMaxY - rawMinY, rawMaxZ - rawMinZ],
    triCount,
  );
}

export function parseStlMeshes(buf: ArrayBuffer): GlbDrawPrim[] {
  return parseStlModel(buf).prims;
}

export function parse3dModel(buf: ArrayBuffer, filename = ""): Parsed3dModel {
  if (buf.byteLength >= 20 && new DataView(buf).getUint32(0, true) === 0x46546c67) {
    const prims = parseGlbMeshes(buf);
    const triCount = Math.floor(prims.reduce((s, p) => s + p.vertexCount, 0) / 3);
    return { prims, format: "glb", triCount };
  }
  if (/\.stl$/i.test(filename)) return parseStlModel(buf);
  return parseStlModel(buf);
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
uniform int uWire;
uniform sampler2D uTex;
out vec4 fragColor;
void main() {
  if (uWire == 1) {
    fragColor = vec4(0.11, 0.14, 0.2, 0.55);
    return;
  }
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

const MAX_MODEL_CACHE_BYTES = 20 * 1024 * 1024;
const MAX_MODEL_CACHE_BYTES_MOBILE = 6 * 1024 * 1024;
const MAX_CONCURRENT_3D_LOADS = 2;
const MAX_LIVE_GL_MOBILE = 1;
const MAX_LIVE_GL_DESKTOP = 4;

const parsedModelCache = new Map<string, { model: Parsed3dModel; bytes: number }>();
let parsedModelCacheBytes = 0;
const inflightModelCache = new Map<string, Promise<Parsed3dModel>>();
const posterCache = new Map<string, string>();
const primBitmapCache = new WeakMap<GlbDrawPrim, ImageBitmap>();
const liveGlLru = new Map<string, () => void>();
let active3dLoads = 0;
const queued3dLoads: Array<() => void> = [];
let glVisBound = false;

const isMobile3d = (): boolean =>
  typeof window !== "undefined" &&
  (window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 1 && window.innerWidth <= 900));

function estimateModelBytes(model: Parsed3dModel): number {
  let bytes = 0;
  for (const p of model.prims) {
    bytes += p.positions.byteLength + p.normals.byteLength + (p.colors?.byteLength || 0) + (p.uvs?.byteLength || 0) + (p.texBytes?.byteLength || 0);
  }
  return Math.max(1024, bytes);
}

function getCachedModel(key: string): Parsed3dModel | undefined {
  const hit = parsedModelCache.get(key);
  if (!hit) return undefined;
  parsedModelCache.delete(key);
  parsedModelCache.set(key, hit);
  return hit.model;
}

function putCachedModel(key: string, model: Parsed3dModel): void {
  const bytes = estimateModelBytes(model);
  const prev = parsedModelCache.get(key);
  if (prev) {
    parsedModelCacheBytes -= prev.bytes;
    parsedModelCache.delete(key);
  }
  parsedModelCache.set(key, { model, bytes });
  parsedModelCacheBytes += bytes;
  const capBytes = isMobile3d() ? MAX_MODEL_CACHE_BYTES_MOBILE : MAX_MODEL_CACHE_BYTES;
  while (parsedModelCacheBytes > capBytes && parsedModelCache.size > 1) {
    const oldestKey = parsedModelCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = parsedModelCache.get(oldestKey);
    parsedModelCache.delete(oldestKey);
    if (oldest) parsedModelCacheBytes -= oldest.bytes;
  }
}

function runWith3dLoadSlot<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      active3dLoads++;
      task()
        .then(resolve, reject)
        .finally(() => {
          active3dLoads = Math.max(0, active3dLoads - 1);
          const next = queued3dLoads.shift();
          if (next) next();
        });
    };
    if (active3dLoads < MAX_CONCURRENT_3D_LOADS) start();
    else queued3dLoads.push(start);
  });
}

function ensureGlLifecycleHooks(): void {
  if (glVisBound || typeof document === "undefined") return;
  glVisBound = true;
  const parkAll = () => {
    if (!isMobile3d()) return;
    for (const [id, park] of Array.from(liveGlLru.entries())) {
      liveGlLru.delete(id);
      try {
        park();
      } catch {
        // ignore
      }
    }
    releaseSharedSnapshotGl();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) parkAll();
  });
  window.addEventListener("pagehide", parkAll);
}

function claimLiveGlSlot(slotKey: string, park: () => void): void {
  ensureGlLifecycleHooks();
  liveGlLru.delete(slotKey);
  liveGlLru.set(slotKey, park);
  const cap = isMobile3d() ? MAX_LIVE_GL_MOBILE : MAX_LIVE_GL_DESKTOP;
  while (liveGlLru.size > cap) {
    const victimKey = liveGlLru.keys().next().value;
    if (!victimKey || victimKey === slotKey) break;
    const victimPark = liveGlLru.get(victimKey);
    liveGlLru.delete(victimKey);
    try {
      victimPark?.();
    } catch {
      // ignore
    }
  }
}

function loseGlContext(gl: WebGL2RenderingContext | null): void {
  if (!gl) return;
  try {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // ignore
  }
}

// Single shared offscreen WebGL2 poster rasterizer (auto-loses its context after 1.2s idle -> 0 idle WebGL contexts!)
let snapCanvas: HTMLCanvasElement | null = null;
let snapGl: WebGL2RenderingContext | null = null;
let snapProg: WebGLProgram | null = null;
let snapLocs: {
  uProj: WebGLUniformLocation | null;
  uView: WebGLUniformLocation | null;
  uBaseColor: WebGLUniformLocation | null;
  uHasTex: WebGLUniformLocation | null;
  uWire: WebGLUniformLocation | null;
} | null = null;
let snapIdleTimer: number | null = null;

function releaseSharedSnapshotGl(): void {
  if (snapIdleTimer !== null) {
    window.clearTimeout(snapIdleTimer);
    snapIdleTimer = null;
  }
  if (snapGl) {
    if (snapProg) {
      try {
        snapGl.deleteProgram(snapProg);
      } catch {
        // ignore
      }
    }
    loseGlContext(snapGl);
  }
  if (snapCanvas) {
    snapCanvas.width = 1;
    snapCanvas.height = 1;
  }
  snapGl = null;
  snapProg = null;
  snapLocs = null;
  snapCanvas = null;
}

function compileProgram(gl: WebGL2RenderingContext): {
  prog: WebGLProgram;
  uProj: WebGLUniformLocation | null;
  uView: WebGLUniformLocation | null;
  uBaseColor: WebGLUniformLocation | null;
  uHasTex: WebGLUniformLocation | null;
  uWire: WebGLUniformLocation | null;
} {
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
  return {
    prog,
    uProj: gl.getUniformLocation(prog, "uProj"),
    uView: gl.getUniformLocation(prog, "uView"),
    uBaseColor: gl.getUniformLocation(prog, "uBaseColor"),
    uHasTex: gl.getUniformLocation(prog, "uHasTex"),
    uWire: gl.getUniformLocation(prog, "uWire"),
  };
}

function renderPosterDataUrl(
  model: Parsed3dModel,
  yaw: number,
  pitch: number,
  dist: number,
  showWire: boolean,
): string | null {
  if (typeof document === "undefined" || model.prims.length === 0) return null;
  const mobile = isMobile3d();
  const cw = mobile ? 280 : 520;
  const ch = mobile ? 224 : 416;
  if (!snapCanvas) snapCanvas = document.createElement("canvas");
  if (snapCanvas.width !== cw || snapCanvas.height !== ch) {
    snapCanvas.width = cw;
    snapCanvas.height = ch;
  }
  if (!snapGl || snapGl.isContextLost()) {
    snapGl = snapCanvas.getContext("webgl2", {
      antialias: !mobile,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    if (!snapGl) return null;
    const built = compileProgram(snapGl);
    snapProg = built.prog;
    snapLocs = built;
  }
  const gl = snapGl;
  const locs = snapLocs!;
  gl.viewport(0, 0, cw, ch);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(snapProg);
  gl.uniformMatrix4fv(locs.uProj, false, mat4Perspective(0.68, cw / ch, 0.1, 20));
  gl.uniformMatrix4fv(locs.uView, false, mat4Orbit(yaw, pitch, dist));

  for (const p of model.prims) {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const bufs: WebGLBuffer[] = [];
    const mkBuf = (loc: number, data: Float32Array, size: number) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      bufs.push(b);
    };
    mkBuf(0, p.positions, 3);
    mkBuf(1, p.normals, 3);
    if (p.colors) mkBuf(2, p.colors, 3);
    else {
      gl.disableVertexAttribArray(2);
      gl.vertexAttrib3f(2, 1, 1, 1);
    }
    if (p.uvs) mkBuf(3, p.uvs, 2);
    else {
      gl.disableVertexAttribArray(3);
      gl.vertexAttrib2f(3, 0, 0);
    }
    gl.uniform1i(locs.uWire, 0);
    gl.uniform4fv(locs.uBaseColor, p.baseColor);
    const cachedBmp = primBitmapCache.get(p);
    let tempTex: WebGLTexture | null = null;
    if (cachedBmp && p.uvs) {
      tempTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tempTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cachedBmp);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.uniform1i(locs.uHasTex, 1);
    } else {
      gl.uniform1i(locs.uHasTex, 0);
    }
    if (showWire) {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
    }
    gl.drawArrays(gl.TRIANGLES, 0, p.vertexCount);
    if (tempTex) gl.deleteTexture(tempTex);
    if (showWire) {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      const tris = Math.floor(p.vertexCount / 3);
      const drawTris = Math.min(tris, 80_000);
      const step = tris > drawTris ? tris / drawTris : 1;
      const idx = new Uint32Array(drawTris * 6);
      for (let k = 0; k < drawTris; k++) {
        const v0 = Math.floor(k * step) * 3;
        idx[k * 6] = v0;
        idx[k * 6 + 1] = v0 + 1;
        idx[k * 6 + 2] = v0 + 1;
        idx[k * 6 + 3] = v0 + 2;
        idx[k * 6 + 4] = v0 + 2;
        idx[k * 6 + 5] = v0;
      }
      const wb = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wb);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.uniform1i(locs.uWire, 1);
      gl.drawElements(gl.LINES, idx.length, gl.UNSIGNED_INT, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      bufs.push(wb);
    }
    gl.bindVertexArray(null);
    gl.deleteVertexArray(vao);
    for (const b of bufs) gl.deleteBuffer(b);
  }
  gl.finish();
  let url: string | null = null;
  try {
    url = snapCanvas.toDataURL("image/png");
  } catch {
    url = null;
  }
  if (snapIdleTimer !== null) window.clearTimeout(snapIdleTimer);
  snapIdleTimer = window.setTimeout(releaseSharedSnapshotGl, mobile ? 350 : 1200);
  return url;
}

function fmtTriCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M tris`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k tris`;
  return `${n} tris`;
}

function fmtDims(d?: [number, number, number]): string {
  if (!d) return "";
  const [x, y, z] = d;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return "";
  const mx = Math.max(x, y, z);
  if (mx <= 0) return "";
  const f = (v: number) => (mx >= 10 ? String(Math.round(v)) : v.toFixed(1));
  return `${f(x)}×${f(y)}×${f(z)}`;
}

async function fetchModelWithRetry(url: string, filename: string): Promise<Parsed3dModel> {
  return runWith3dLoadSlot(async () => {
    const delays = [1000, 2000, 3500, 5000];
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url);
      if (r.ok) {
        const ab = await r.arrayBuffer();
        return parse3dModel(ab, filename);
      }
      if (r.status === 404 && attempt < delays.length && !url.startsWith("blob:")) {
        await new Promise((res) => window.setTimeout(res, delays[attempt]));
        continue;
      }
      throw new Error(`HTTP ${r.status}`);
    }
  });
}

/** The viewer's own look, put on the page the first time a model is drawn (the app's page does not carry it). */
const GLB_CSS = `.fw-glb-poster{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 10px 16px rgba(0,0,0,.2))}:root[data-theme=dark] .fw-glb-poster{filter:drop-shadow(0 12px 20px rgba(0,0,0,.55))}.fw-glb-canvas{display:block;width:100%;height:100%;background:transparent!important;touch-action:none;filter:drop-shadow(0 10px 16px rgba(0,0,0,.2))}:root[data-theme=dark] .fw-glb-canvas{filter:drop-shadow(0 12px 20px rgba(0,0,0,.55))}@media (pointer:coarse){.fw-glb-poster,.fw-glb-canvas,:root[data-theme=dark] .fw-glb-poster,:root[data-theme=dark] .fw-glb-canvas{filter:none}}.fw-glb-canvas.is-parked{opacity:0}.fw-glb-hud{position:absolute;top:4px;left:6px;right:6px;display:flex;align-items:center;flex-wrap:wrap;justify-content:flex-start;gap:5px;pointer-events:none;opacity:0;transition:opacity .14s ease;z-index:4}.field-card:hover .fw-glb-hud,.field-card.selected .fw-glb-hud,.fw-glb-stage.is-active .fw-glb-hud{opacity:1}.fw-glb-badge,.fw-glb-meta{pointer-events:auto;font-family:var(--font-mono);font-size:10px;font-weight:700;padding:2.5px 8px;border-radius:999px;background:rgba(24,24,22,.74);color:#f6f5f0;backdrop-filter:blur(4px);user-select:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fw-glb-badge{cursor:grab}.fw-glb-badge:active{cursor:grabbing}.fw-glb-meta{font-weight:600;opacity:.88;pointer-events:none}.fw-glb-spin-btn,.fw-glb-wire-btn{pointer-events:auto;border:1px solid rgba(255,255,255,.22);background:rgba(24,24,22,.74);color:#f6f5f0;border-radius:999px;padding:2.5px 8px;font-family:var(--font-mono);font-size:10px;font-weight:700;cursor:pointer}.fw-glb-spin-btn.active,.fw-glb-wire-btn.active{background:var(--accent);border-color:var(--accent)}`;
let styled = false;

export function renderGlbModelSegment(
  att: AttachmentItem,
  assetUrl: string | null,
  cardId?: string,
): HTMLElement {
  if (!styled) document.head.append(Object.assign(document.createElement("style"), { textContent: GLB_CSS })), (styled = true);
  const mobile = isMobile3d();
  const slotKey = cardId || att.assetId || `${Math.random()}`;
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-glb-card";

  const stage = document.createElement("div");
  stage.className = "fw-glb-stage";
  stage.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement | null)?.closest("[data-card-drag]")) return;
    e.stopPropagation();
  });

  const posterImg = document.createElement("img");
  posterImg.className = "fw-glb-poster";
  posterImg.alt = "";
  posterImg.draggable = false;
  posterImg.hidden = true;
  stage.appendChild(posterImg);

  let canvas = document.createElement("canvas");
  canvas.className = "fw-glb-canvas is-parked";
  canvas.width = 1;
  canvas.height = 1;
  stage.appendChild(canvas);

  const hud = document.createElement("div");
  hud.className = "fw-glb-hud";
  const badge = document.createElement("span");
  badge.className = "fw-glb-badge";
  const rawName = att.originalName || att.name;
  const isStlName = /\.stl$/i.test(rawName) || att.mimeType === "model/stl";
  const cleanName = rawName.replace(/\.(?:glb|gltf|stl)$/i, "");
  const kindTag = isStlName ? "STL" : "3D";
  if (cardId) {
    badge.dataset.cardDrag = cardId;
    badge.textContent = `⠿ ${kindTag} · ${cleanName}`;
    badge.title = "Move";
  } else {
    badge.textContent = `${kindTag} · ${cleanName}`;
  }
  let autoSpin = !mobile;
  const spinBtn = document.createElement("button");
  spinBtn.type = "button";
  spinBtn.className = `fw-glb-spin-btn${autoSpin ? " active" : ""}`;
  spinBtn.textContent = "⟳ Spin";
  spinBtn.title = "Turntable spin";
  const wireBtn = document.createElement("button");
  wireBtn.type = "button";
  wireBtn.className = "fw-glb-wire-btn";
  wireBtn.textContent = "◇ Wire";
  wireBtn.title = "Toggle mesh wireframe overlay";
  const metaPill = document.createElement("span");
  metaPill.className = "fw-glb-meta";
  metaPill.hidden = true;
  hud.append(badge, spinBtn, wireBtn, metaPill);
  stage.appendChild(hud);

  const statusEl = document.createElement("div");
  statusEl.className = "fw-glb-status";
  statusEl.textContent = assetUrl ? "Loading 3D model…" : "Tinking.... loading 3D file";
  stage.appendChild(statusEl);
  wrap.appendChild(stage);

  if (!assetUrl) return wrap;

  let showWire = false;
  let yaw = 0.42;
  let pitch = isStlName ? 0.28 : 0.18;
  let dist = 2.35;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const activePtrs = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  let loadedModel: Parsed3dModel | null = null;
  let liveTeardown: ((capturePoster?: boolean) => void) | null = null;
  let idleParkTimer: number | null = null;
  let onScreen = true;
  let lastGoodPosterUrl = "";

  const scheduleIdlePark = () => {
    if (idleParkTimer !== null) {
      window.clearTimeout(idleParkTimer);
      idleParkTimer = null;
    }
    if (!mobile || autoSpin || !liveTeardown) return;
    idleParkTimer = window.setTimeout(() => {
      idleParkTimer = null;
      if (!autoSpin && !dragging && activePtrs.size === 0 && liveTeardown) {
        liveTeardown(true);
      }
    }, 2200);
  };

  const paintPoster = (model: Parsed3dModel, useCache: boolean): boolean => {
    const cacheKey = `${att.assetId}|${showWire ? 1 : 0}`;
    const cached = useCache ? posterCache.get(cacheKey) : undefined;
    const url = cached || renderPosterDataUrl(model, yaw, pitch, dist, showWire);
    if (!url) return false;
    if (useCache && !cached) {
      posterCache.set(cacheKey, url);
      if (posterCache.size > 48) {
        const first = posterCache.keys().next().value;
        if (first) posterCache.delete(first);
      }
    }
    lastGoodPosterUrl = url;
    posterImg.src = url;
    posterImg.hidden = false;
    canvas.classList.add("is-parked");
    statusEl.remove();
    if (mobile && !liveTeardown) loadedModel = null;
    return true;
  };

  let loadStarted = false;
  const ensureModel = (onReady: (m: Parsed3dModel) => void): boolean => {
    const hit = loadedModel ?? getCachedModel(att.assetId);
    if (hit) {
      loadedModel = hit;
      onReady(hit);
      return true;
    }
    if (!assetUrl || !stage.isConnected) return false;
    loadStarted = true;
    let pending = inflightModelCache.get(att.assetId);
    if (!pending) {
      pending = fetchModelWithRetry(assetUrl, rawName)
        .then((model) => {
          putCachedModel(att.assetId, model);
          inflightModelCache.delete(att.assetId);
          return model;
        })
        .catch((err) => {
          inflightModelCache.delete(att.assetId);
          throw err;
        });
      inflightModelCache.set(att.assetId, pending);
    }
    void pending
      .then((model) => {
        if (!stage.isConnected) return;
        loadedModel = model;
        if (model.triCount > 0 && metaPill.hidden) {
          const dStr = fmtDims(model.dims);
          metaPill.textContent = dStr ? `${fmtTriCount(model.triCount)} · ${dStr}` : fmtTriCount(model.triCount);
          metaPill.hidden = false;
        }
        onReady(model);
      })
      .catch(() => {});
    return false;
  };

  const wakeLiveGl = () => {
    if (!loadedModel || liveTeardown || !stage.isConnected) return;
    const model = loadedModel;
    const prims = model.prims;
    if (prims.length === 0) return;

    // Replace parked 1x1 canvas with a fresh canvas so a previously lost context never blocks getContext("webgl2").
    const freshCanvas = document.createElement("canvas");
    freshCanvas.className = "fw-glb-canvas";
    const maxW = mobile ? 384 : 560;
    const maxH = mobile ? 308 : 440;
    const dpr = Math.min(mobile ? 1.5 : 2, window.devicePixelRatio || 1);
    freshCanvas.width = Math.min(maxW, Math.max(180, Math.round((stage.clientWidth || 280) * dpr)));
    freshCanvas.height = Math.min(maxH, Math.max(150, Math.round((stage.clientHeight || 220) * dpr)));
    canvas.replaceWith(freshCanvas);
    canvas = freshCanvas;

    const gl = canvas.getContext("webgl2", {
      antialias: !mobile,
      alpha: true,
      powerPreference: mobile ? "low-power" : "default",
    });
    if (!gl) {
      canvas.width = 1;
      canvas.height = 1;
      canvas.classList.add("is-parked");
      if (posterImg.hidden) statusEl.textContent = "3D model ready (WebGL2 disabled in this view)";
      return;
    }
    statusEl.remove();

    let disposed = false;
    let rafId: number | null = null;
    const { prog, uProj, uView, uBaseColor, uHasTex, uWire } = compileProgram(gl);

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

      let wireBuf: WebGLBuffer | null = null;
      let wireCount = 0;
      const getWire = () => {
        if (wireBuf) return { buf: wireBuf, count: wireCount };
        const tris = Math.floor(p.vertexCount / 3);
        const drawTris = Math.min(tris, 80_000);
        const step = tris > drawTris ? tris / drawTris : 1;
        const idx = new Uint32Array(drawTris * 6);
        for (let k = 0; k < drawTris; k++) {
          const v0 = Math.floor(k * step) * 3;
          idx[k * 6] = v0;
          idx[k * 6 + 1] = v0 + 1;
          idx[k * 6 + 2] = v0 + 1;
          idx[k * 6 + 3] = v0 + 2;
          idx[k * 6 + 4] = v0 + 2;
          idx[k * 6 + 5] = v0;
        }
        wireBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
        wireCount = idx.length;
        bufs.push(wireBuf);
        return { buf: wireBuf, count: wireCount };
      };

      let tex: WebGLTexture | null = null;
      let texReady = false;
      const uploadTexBmp = (bmp: ImageBitmap) => {
        if (disposed || gl.isContextLost()) return;
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        texReady = true;
      };
      if (p.texBytes && typeof createImageBitmap === "function") {
        const existingBmp = primBitmapCache.get(p);
        if (existingBmp) {
          uploadTexBmp(existingBmp);
        } else {
          void createImageBitmap(new Blob([p.texBytes as unknown as BlobPart], { type: p.texMime }))
            .then((bmp) => {
              if (!primBitmapCache.has(p)) primBitmapCache.set(p, bmp);
              else bmp.close();
              uploadTexBmp(primBitmapCache.get(p)!);
            })
            .catch(() => {});
        }
      }
      return { vao, bufs, count: p.vertexCount, baseColor: p.baseColor, getTex: () => (texReady ? tex : null), getWire };
    });

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const drawFrame = () => {
      if (disposed || gl.isContextLost()) return;
      const cw = Math.min(maxW, Math.max(180, Math.round((stage.clientWidth || 280) * dpr)));
      const ch = Math.min(maxH, Math.max(150, Math.round((stage.clientHeight || 220) * dpr)));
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
        gl.uniform1i(uWire, 0);
        gl.uniform4fv(uBaseColor, gp.baseColor);
        const t = gp.getTex();
        if (t) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.uniform1i(uHasTex, 1);
        } else {
          gl.uniform1i(uHasTex, 0);
        }
        if (showWire) {
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(1, 1);
        }
        gl.drawArrays(gl.TRIANGLES, 0, gp.count);
        if (showWire) {
          gl.disable(gl.POLYGON_OFFSET_FILL);
          const w = gp.getWire();
          gl.uniform1i(uWire, 1);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, w.buf);
          gl.drawElements(gl.LINES, w.count, gl.UNSIGNED_INT, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
        }
      }
      gl.bindVertexArray(null);
    };

    const teardown = (capturePoster = true) => {
      if (disposed) return;
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (idleParkTimer !== null) {
        window.clearTimeout(idleParkTimer);
        idleParkTimer = null;
      }
      // Always release the live WebGL2 context FIRST so mobile never holds two contexts at once.
      if (!gl.isContextLost()) {
        for (const gp of gpuPrims) {
          gl.deleteVertexArray(gp.vao);
          for (const b of gp.bufs) gl.deleteBuffer(b);
          const t = gp.getTex();
          if (t) gl.deleteTexture(t);
        }
        gl.deleteProgram(prog);
        loseGlContext(gl);
      }
      stage.classList.remove("is-active");
      liveGlLru.delete(slotKey);
      if (liveTeardown === teardown) liveTeardown = null;
      if (stage.isConnected) {
        const parked = document.createElement("canvas");
        parked.className = "fw-glb-canvas is-parked";
        parked.width = 1;
        parked.height = 1;
        canvas.replaceWith(parked);
        canvas = parked;
        // Re-render poster on the preserveDrawingBuffer:true offscreen rasterizer (never toDataURL on preserveDrawingBuffer:false canvas!).
        if (capturePoster) {
          const snap = renderPosterDataUrl(model, yaw, pitch, dist, showWire);
          if (snap) {
            lastGoodPosterUrl = snap;
            posterImg.src = snap;
          }
        }
        if (!posterImg.src && lastGoodPosterUrl) posterImg.src = lastGoodPosterUrl;
        if (posterImg.src) posterImg.hidden = false;
      } else {
        canvas.width = 1;
        canvas.height = 1;
      }
      if (mobile) loadedModel = null;
    };

    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      teardown(false);
    });

    liveTeardown = teardown;
    claimLiveGlSlot(slotKey, () => teardown(true));
    stage.classList.add("is-active");

    let prevT = performance.now();
    let drawn = "";
    const tick = (now: number) => {
      if (disposed) return;
      if (!stage.isConnected) {
        teardown(false);
        return;
      }
      const dt = Math.min(0.08, (now - prevT) / 1000);
      prevT = now;
      if ((!onScreen && !dragging && activePtrs.size === 0) || document.hidden) {
        if (mobile) {
          teardown(true);
          return;
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      if (autoSpin && !dragging) yaw += dt * 0.72;
      const state = `${yaw},${pitch},${dist},${showWire ? 1 : 0},${stage.clientWidth},${stage.clientHeight},${gpuPrims.filter((g) => g.getTex()).length}`;
      if (state !== drawn) {
        drawn = state;
        drawFrame();
      }
      rafId = window.requestAnimationFrame(tick);
    };
    drawFrame();
    posterImg.hidden = true;
    rafId = window.requestAnimationFrame(tick);
    scheduleIdlePark();
  };

  spinBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    autoSpin = !autoSpin;
    spinBtn.classList.toggle("active", autoSpin);
    if (autoSpin) ensureModel(() => wakeLiveGl());
    else scheduleIdlePark();
  });
  wireBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    showWire = !showWire;
    wireBtn.classList.toggle("active", showWire);
    if (liveTeardown) return;
    ensureModel((m) => {
      if (mobile) {
        if (!paintPoster(m, false)) wakeLiveGl();
      } else {
        wakeLiveGl();
      }
    });
  });

  stage.addEventListener("dblclick", (e) => {
    if ((e.target as HTMLElement | null)?.closest("button, [data-card-drag]")) return;
    e.stopPropagation();
    yaw = 0.42;
    pitch = isStlName ? 0.28 : 0.18;
    dist = 2.35;
    if (!liveTeardown) ensureModel((m) => { paintPoster(m, true); });
  });

  stage.addEventListener("pointerenter", () => {
    if (!mobile && !liveTeardown) {
      const m = loadedModel ?? getCachedModel(att.assetId);
      if (m) {
        loadedModel = m;
        wakeLiveGl();
      }
    }
  });

  stage.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement | null)?.closest("button, [data-card-drag]")) return;
    e.stopPropagation();
    if (!liveTeardown) ensureModel(() => wakeLiveGl());
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePtrs.size === 2) {
      const [a, b] = [...activePtrs.values()];
      pinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      dragging = false;
    } else {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });
  stage.addEventListener("pointermove", (e) => {
    if (activePtrs.has(e.pointerId)) activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePtrs.size === 2) {
      const [a, b] = [...activePtrs.values()];
      const nextDist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinchDist > 4 && nextDist > 4) {
        dist = Math.max(1.25, Math.min(4.5, dist * (pinchDist / nextDist)));
      }
      pinchDist = nextDist;
      return;
    }
    if (!dragging) return;
    yaw += (e.clientX - lastX) * 0.012;
    pitch = Math.max(-1.35, Math.min(1.35, pitch + (e.clientY - lastY) * 0.012));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const endDrag = (e: PointerEvent) => {
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) pinchDist = 0;
    if (activePtrs.size === 0) {
      dragging = false;
      scheduleIdlePark();
    }
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  const onModelReady = (model: Parsed3dModel) => {
    if (!stage.isConnected) return;
    loadedModel = model;
    if (model.prims.length === 0) {
      statusEl.textContent = "Empty 3D mesh";
      return;
    }
    if (model.triCount > 0) {
      const dStr = fmtDims(model.dims);
      metaPill.textContent = dStr ? `${fmtTriCount(model.triCount)} · ${dStr}` : fmtTriCount(model.triCount);
      metaPill.hidden = false;
    }
    if (mobile || liveGlLru.size >= MAX_LIVE_GL_DESKTOP) {
      if (!paintPoster(model, true)) {
        statusEl.textContent = "3D model ready (WebGL2 disabled in this view)";
      }
      return;
    }
    wakeLiveGl();
  };

  const startModelLoad = () => {
    if (loadStarted) return;
    loadStarted = true;
    if (statusEl.isConnected) statusEl.textContent = "Loading 3D…";
    let pending = inflightModelCache.get(att.assetId);
    if (!pending) {
      pending = fetchModelWithRetry(assetUrl, rawName)
        .then((model) => {
          putCachedModel(att.assetId, model);
          inflightModelCache.delete(att.assetId);
          return model;
        })
        .catch((err) => {
          inflightModelCache.delete(att.assetId);
          throw err;
        });
      inflightModelCache.set(att.assetId, pending);
    }
    void pending
      .then((model) => {
        if (stage.isConnected) onModelReady(model);
      })
      .catch((err) => {
        if (!statusEl.isConnected) return;
        const m = err instanceof Error ? err.message : "";
        statusEl.textContent = /^HTTP /.test(m) ? `Could not load 3D model (${m})` : GLB_REFUSED;
      });
  };

  if (typeof IntersectionObserver !== "undefined") {
    const watcher = new IntersectionObserver(
      (es) => {
        if (!stage.isConnected) {
          watcher.disconnect();
          liveTeardown?.(false);
          return;
        }
        onScreen = Boolean(es[es.length - 1]?.isIntersecting);
        if (onScreen && !loadStarted) {
          startModelLoad();
        }
        if (!onScreen && !dragging && activePtrs.size === 0 && liveTeardown && (mobile || liveGlLru.size >= MAX_LIVE_GL_DESKTOP)) {
          liveTeardown(true);
        } else if (onScreen && !mobile && loadedModel && !liveTeardown && liveGlLru.size < MAX_LIVE_GL_DESKTOP) {
          wakeLiveGl();
        }
      },
      { rootMargin: "140px" },
    );
    watcher.observe(stage);
  }

  const hit = getCachedModel(att.assetId);
  const deferUntilVisible = mobile && !hit && typeof IntersectionObserver !== "undefined" && att.sizeBytes > 65_536;
  if (!hit && att.sizeBytes > GLB_LIMITS.bytes) {
    loadStarted = true;
    statusEl.textContent = GLB_REFUSED;
  } else if (hit) {
    loadStarted = true;
    window.requestAnimationFrame(() => onModelReady(hit));
  } else if (deferUntilVisible) {
    statusEl.textContent = "3D model · Pan closer or tap";
  } else {
    startModelLoad();
  }

  return wrap;
}
