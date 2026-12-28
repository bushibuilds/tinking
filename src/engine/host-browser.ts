// The engine's host in a web page (the site build swaps this file in for host.ts).
// Files live in memory, in the same layout as the data folder on a computer, and every
// write is handed to a persist hook (IndexedDB in the page, nothing in tests). There is no
// shell, no AI harness and no network here: LOCAL_MACHINE is false and the engine says so.

type Data = string | Uint8Array;
interface Entry { data: Data; mtimeMs: number }

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Bytes with Buffer's `toString(encoding)`, which is all the engine asks of a Buffer. */
export class Bytes extends Uint8Array {
  override toString(encoding = "utf8"): string {
    if (encoding === "hex") {
      let s = "";
      for (let i = 0; i < this.length; i++) s += this[i]!.toString(16).padStart(2, "0");
      return s;
    }
    if (encoding === "base64") {
      let bin = "";
      for (let i = 0; i < this.length; i++) bin += String.fromCharCode(this[i]!);
      return btoa(bin);
    }
    return dec.decode(this);
  }
}

const asBytes = (d: Data | ArrayBufferView): Bytes =>
  typeof d === "string" ? new Bytes(enc.encode(d)) : new Bytes(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));

// ---- path (POSIX, cwd "/") ----
function normalize(p: string): string {
  const abs = p.startsWith("/");
  const out: string[] = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  const s = out.join("/");
  return abs ? `/${s}` : s || ".";
}
export const path = {
  sep: "/",
  delimiter: ":",
  normalize,
  join: (...parts: string[]) => normalize(parts.filter(Boolean).join("/")),
  resolve: (...parts: string[]) => {
    let r = "/";
    for (const p of parts) if (p) r = p.startsWith("/") ? p : `${r}/${p}`;
    return normalize(r);
  },
  dirname: (p: string) => {
    const n = normalize(p);
    const i = n.lastIndexOf("/");
    return i <= 0 ? (n.startsWith("/") ? "/" : ".") : n.slice(0, i);
  },
  basename: (p: string, ext?: string) => {
    const b = normalize(p).split("/").pop() || "";
    return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
  },
  extname: (p: string) => {
    const b = normalize(p).split("/").pop() || "";
    const i = b.lastIndexOf(".");
    return i > 0 ? b.slice(i) : "";
  },
};

// ---- the file store ----
const files = new Map<string, Entry>();
const dirs = new Set<string>(["/"]);
let clock = 0;
const tick = () => (clock = Math.max(Date.now(), clock + 1));

/** Paths that matter only while the page is open: never stored, never sent to other tabs. */
export function isScratch(p: string): boolean {
  return p.endsWith(".tmp") || /\/(locks|presence|trash)\//.test(p);
}

type PersistHook = (p: string, data: Data | null) => void;
let persistHook: PersistHook | null = null;
export function setPersistHook(fn: PersistHook | null): void {
  persistHook = fn;
}

function addDirs(p: string): void {
  for (let d = path.dirname(p); !dirs.has(d); d = path.dirname(d)) dirs.add(d);
}

function put(p: string, data: Data, persist = true): void {
  addDirs(p);
  files.set(p, { data, mtimeMs: tick() });
  if (persist && persistHook && !isScratch(p)) persistHook(p, data);
}

function drop(p: string, persist = true): void {
  files.delete(p);
  if (persist && persistHook && !isScratch(p)) persistHook(p, null);
}

/** Loads stored files at start, or applies another tab's write. Never persisted again. */
export function applyStored(p: string, data: Data | null): void {
  const n = normalize(p);
  if (data === null) drop(n, false);
  else put(n, data, false);
}

function fsError(code: string, op: string, p: string): Error {
  return Object.assign(new Error(`${code}: ${op} '${p}'`), { code });
}

const fds = new Map<number, string>();
let nextFd = 3;

function stat(p: string) {
  const n = normalize(p);
  const f = files.get(n);
  if (f) {
    const size = typeof f.data === "string" ? f.data.length : f.data.byteLength;
    return { mtimeMs: f.mtimeMs, size, isFile: () => true, isDirectory: () => false };
  }
  if (dirs.has(n)) return { mtimeMs: 0, size: 0, isFile: () => false, isDirectory: () => true };
  throw fsError("ENOENT", "stat", p);
}

function children(dir: string): string[] {
  const n = normalize(dir);
  const prefix = n === "/" ? "/" : `${n}/`;
  const out = new Set<string>();
  for (const k of [...files.keys(), ...dirs]) {
    if (k !== n && k.startsWith(prefix)) out.add(k.slice(prefix.length).split("/")[0]!);
  }
  return [...out];
}

export const fs = {
  constants: { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1 },
  existsSync: (p: string) => {
    const n = normalize(p);
    return files.has(n) || dirs.has(n);
  },
  statSync: stat,
  accessSync: (p: string) => {
    stat(p);
  },
  realpathSync: (p: string) => {
    stat(p);
    return normalize(p);
  },
  mkdirSync: (p: string, _opts?: unknown) => {
    const n = normalize(p);
    addDirs(`${n}/x`);
  },
  mkdtempSync: (prefix: string) => {
    const p = normalize(`${prefix}${Math.random().toString(36).slice(2, 8)}`);
    addDirs(`${p}/x`);
    return p;
  },
  readdirSync: (p: string) => {
    if (!dirs.has(normalize(p))) throw fsError("ENOENT", "scandir", p);
    return children(p);
  },
  readFileSync: (p: string, encoding?: string | { encoding?: string }) => {
    const f = files.get(normalize(p));
    if (!f) throw fsError("ENOENT", "open", p);
    const e = typeof encoding === "string" ? encoding : encoding?.encoding;
    if (e) return typeof f.data === "string" ? f.data : dec.decode(f.data);
    return asBytes(f.data);
  },
  writeFileSync: (target: string | number, data: Data | ArrayBufferView, _enc?: unknown) => {
    const p = typeof target === "number" ? fds.get(target) : normalize(target);
    if (!p) throw fsError("EBADF", "write", String(target));
    put(p, typeof data === "string" ? data : asBytes(data));
  },
  openSync: (p: string, flags = "r") => {
    const n = normalize(p);
    if (flags.includes("x") && files.has(n)) throw fsError("EEXIST", "open", p);
    if (flags.includes("w")) put(n, "");
    else if (!files.has(n)) throw fsError("ENOENT", "open", p);
    const fd = nextFd++;
    fds.set(fd, n);
    return fd;
  },
  closeSync: (fd: number) => {
    fds.delete(fd);
  },
  unlinkSync: (p: string) => {
    const n = normalize(p);
    if (!files.has(n)) throw fsError("ENOENT", "unlink", p);
    drop(n);
  },
  renameSync: (from: string, to: string) => {
    const a = normalize(from);
    const b = normalize(to);
    const f = files.get(a);
    if (f) {
      drop(a);
      put(b, f.data);
      return;
    }
    if (!dirs.has(a)) throw fsError("ENOENT", "rename", from);
    for (const k of [...files.keys()]) {
      if (k.startsWith(`${a}/`)) {
        const d = files.get(k)!.data;
        drop(k);
        put(b + k.slice(a.length), d);
      }
    }
    for (const d of [...dirs]) if (d === a || d.startsWith(`${a}/`)) dirs.delete(d);
    addDirs(`${b}/x`);
  },
  rmSync: (p: string, opts?: { recursive?: boolean; force?: boolean }) => {
    const n = normalize(p);
    if (files.has(n)) return drop(n);
    if (!dirs.has(n)) {
      if (opts?.force) return;
      throw fsError("ENOENT", "rm", p);
    }
    for (const k of [...files.keys()]) if (k.startsWith(`${n}/`)) drop(k);
    for (const d of [...dirs]) if (d === n || d.startsWith(`${n}/`)) dirs.delete(d);
  },
  watch: () => ({ close() {} }),
};

// ---- hashing and randomness ----
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const W = new Uint32Array(64);

/** SHA-256 of bytes as lowercase hex: the same digest Node's crypto gives. */
export function sha256Hex(msg: Uint8Array): string {
  const len = msg.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(len / 0x20000000));
  dv.setUint32(total - 4, (len << 3) >>> 0);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15]!, b = W[i - 2]!;
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16]! + s0 + W[i - 7]! + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i]! + W[i]!) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

export function createHash(_algo: "sha256") {
  const parts: Uint8Array[] = [];
  const hash = {
    update(d: Data | ArrayBufferView, _enc?: string) {
      parts.push(typeof d === "string" ? enc.encode(d) : asBytes(d));
      return hash;
    },
    digest(_e: "hex") {
      if (parts.length === 1) return sha256Hex(parts[0]!);
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) {
        all.set(p, o);
        o += p.length;
      }
      return sha256Hex(all);
    },
  };
  return hash;
}

export function randomBytes(n: number): Bytes {
  return crypto.getRandomValues(new Bytes(n));
}

export function randomUUID(): string {
  const b = randomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---- the process: there is none ----
export const LOCAL_MACHINE: boolean = false;
export const PID = 1;
export const env: Record<string, string | undefined> = {};
export const cwd = (): string => "/";
export const isPidAlive = (pid: number): boolean => pid === PID;

/** Never reached in practice: the page runs one request at a time, so no lock is ever held. */
export function sleepSync(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // wait
  }
}

const NEEDS_COMPUTER = "This runs on your computer. Install Tinking to run it.";
const refuse = (): never => {
  throw new Error(NEEDS_COMPUTER);
};
export const execFile = refuse;
export const spawn = refuse;
export type ChildProcess = never;
export const dns = { promises: { lookup: refuse } };
export const inflateRawSync: ((buf: Uint8Array, opts?: { maxOutputLength?: number }) => Uint8Array) | null = null;
export const net = {
  isIP: (s: string): number => (/^\d{1,3}(\.\d{1,3}){3}$/.test(s) ? 4 : s.includes(":") ? 6 : 0),
};
