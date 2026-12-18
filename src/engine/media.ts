import { PID, createHash, dns, fs, net, path } from "./host.js";
import { MAX_ASSET_BYTES, VERSION } from "../constants.js";
import { trimEnds } from "./parser.js";
import type {
  AttachmentItem,
  CitationMeta,
  GitHubMeta,
  MediaKind,
  SocialPostMeta,
  UnfurledLink,
} from "../types.js";

import {
  buildCitationStrings,
  extractReadableArticleText,
  isXVideoAddress,
  tryUnfurlSpecialUrl,
} from "./unfurl-special.js";
import { originalFilename, pictureAbout } from "./picture-about.js";
export { originalFilename };
const MAX_TEXT_EXCERPT_CHARS = 24000;
const MAX_READABLE_ARTICLE_CHARS = 10000;
const MAX_IMAGE_UNFURL_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_UNFURL_BYTES = 20 * 1024 * 1024;
const MAX_AUDIO_UNFURL_BYTES = 20 * 1024 * 1024;
const MAX_PDF_UNFURL_BYTES = MAX_ASSET_BYTES;
const MAX_HTML_UNFURL_BYTES = 512 * 1024;
/** What the link reader says it is to a website. It names the version this program is. */
export const USER_AGENT = `Tinking/${VERSION} (+https://github.com/bushibuilds/tinking)`;
const MAX_THUMB_UNFURL_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
/** A post's video: two downloads at a time in one process, and one time limit for all of a post's attempts. */
export const videoNet = { atOnce: 2, limitMs: 30_000 };
let videosRunning = 0;
const videoLine: Array<() => void> = [];

/** Runs a video download when a place is free; the rest wait in line in the order they came. */
async function inVideoLine<T>(job: () => Promise<T>): Promise<T> {
  if (videosRunning < videoNet.atOnce) videosRunning++;
  else await new Promise<void>((go) => videoLine.push(go));
  try {
    return await job();
  } finally {
    const next = videoLine.shift();
    if (next) next();
    else videosRunning--;
  }
}

const EXT_TO_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
  ".ogv": "video/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".opus": "audio/opus",
  ".flac": "audio/flac",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".key": "application/x-iwork-keynote-sffkey",
  ".pages": "application/x-iwork-pages-sffpages",
  ".pdf": "application/pdf",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".html": "text/html",
  ".htm": "text/html",
  ".xml": "application/xml",
  ".ts": "text/typescript",
  ".tsx": "text/typescript",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".cjs": "text/javascript",
  ".py": "text/x-python",
  ".rs": "text/x-rust",
  ".go": "text/x-go",
  ".yaml": "text/yaml",
  ".yml": "text/yaml",
  ".toml": "text/plain",
  ".sql": "text/plain",
  ".sh": "text/x-shellscript",
  ".css": "text/css",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".tar": "application/x-tar",
};

const TEXT_EXCERPT_EXTS = new Set([
  ".md",
  ".markdown",
  ".txt",
  ".csv",
  ".tsv",
  ".json",
  ".html",
  ".htm",
  ".xml",
  ".svg",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".py",
  ".rs",
  ".go",
  ".yaml",
  ".yml",
  ".toml",
  ".sql",
  ".sh",
  ".css",
]);

const DOC_EXTS = new Set([
  ".pdf",
  ".md",
  ".markdown",
  ".txt",
  ".csv",
  ".tsv",
  ".json",
  ".html",
  ".htm",
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".py",
  ".rs",
  ".go",
  ".yaml",
  ".yml",
  ".toml",
  ".xml",
  ".sql",
  ".sh",
]);

const IMAGE_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".bmp",
  ".ico",
  ".avif",
]);

const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v", ".ogv"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".flac"]);
const MODEL3D_EXTS = new Set([".glb", ".gltf"]);

export function inferMimeType(filename: string, fallback = "application/octet-stream"): string {
  const ext = path.extname(filename).toLowerCase();
  return EXT_TO_MIME[ext] ?? fallback;
}

function extFromMime(mimeType: string): string {
  const clean = mimeType.split(";")[0]!.trim().toLowerCase();
  for (const [ext, mime] of Object.entries(EXT_TO_MIME)) {
    if (mime === clean) return ext;
  }
  return "";
}

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename || "file");
  const clean = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .replace(/_+/g, "_")
    .slice(0, 80);
  return clean || "file";
}

function classifyMediaKind(filename: string, mimeType: string): MediaKind {
  const mime = mimeType.split(";")[0]!.trim().toLowerCase();
  const ext = path.extname(filename).toLowerCase();
  if (mime.startsWith("image/") || IMAGE_EXTS.has(ext)) return "image";
  if (mime.startsWith("audio/") || AUDIO_EXTS.has(ext)) return "audio";
  if (mime.startsWith("model/gltf") || MODEL3D_EXTS.has(ext)) return "model3d";
  if (mime.startsWith("video/") || VIDEO_EXTS.has(ext)) return "video";
  if (
    mime === "application/pdf" ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    DOC_EXTS.has(ext)
  ) {
    return "document";
  }
  return "file";
}

function extractTextExcerpt(
  filename: string,
  mimeType: string,
  buffer: Buffer,
): string | undefined {
  const mime = mimeType.split(";")[0]!.trim().toLowerCase();
  const ext = path.extname(filename).toLowerCase();
  const isTextLike =
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "image/svg+xml" ||
    TEXT_EXCERPT_EXTS.has(ext);
  if (!isTextLike) return undefined;

  const sample = buffer.subarray(0, Math.min(buffer.byteLength, 65536));
  // Guard against binary files disguised with a text extension
  if (sample.includes(0)) return undefined;

  // Decoded, not toString(): a picture an answer draws arrives as a plain Uint8Array, whose
  // toString() is its byte numbers joined by commas.
  const text = new TextDecoder().decode(sample).trim();
  if (!text) return undefined;
  return text.length <= MAX_TEXT_EXCERPT_CHARS
    ? text
    : text.slice(0, MAX_TEXT_EXCERPT_CHARS);
}

/** The id storeAssetBuffer gives these bytes under this name, without writing anything. */
export function deriveAssetId(
  filename: string,
  mimeType: string,
  buffer: Uint8Array,
): { assetId: string; safeName: string; resolvedMime: string } {
  let safeName = sanitizeFilename(filename);
  const resolvedMime =
    mimeType && mimeType !== "application/octet-stream"
      ? mimeType.split(";")[0]!.trim().toLowerCase()
      : inferMimeType(safeName);

  if (!path.extname(safeName)) {
    const inferredExt = extFromMime(resolvedMime);
    if (inferredExt) safeName += inferredExt;
  }

  const hash10 = createHash("sha256").update(buffer).digest("hex").slice(0, 10);
  return { assetId: `${hash10}-${safeName}`, safeName, resolvedMime };
}

export function storeAssetBuffer(
  dataDir: string,
  filename: string,
  mimeType: string,
  buffer: Buffer,
  extra?: {
    textExcerpt?: string;
    waveform?: number[];
    durationSec?: number;
  },
): AttachmentItem {
  if (buffer.byteLength > MAX_ASSET_BYTES) {
    throw new Error(
      `Asset exceeds maximum size of ${MAX_ASSET_BYTES} bytes (got ${buffer.byteLength})`,
    );
  }

  const { assetId, safeName, resolvedMime } = deriveAssetId(filename, mimeType, buffer);

  const assetsDir = path.join(path.resolve(dataDir), "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  const targetPath = path.join(assetsDir, assetId);

  if (!fs.existsSync(targetPath)) {
    const tmpPath = `${targetPath}.${PID}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, targetPath);
  }

  const kind = classifyMediaKind(safeName, resolvedMime);
  const explicitExcerpt = extra?.textExcerpt?.trim()
    ? extra.textExcerpt.trim().slice(0, MAX_TEXT_EXCERPT_CHARS)
    : undefined;
  const textExcerpt = explicitExcerpt ?? extractTextExcerpt(safeName, resolvedMime, buffer);
  const waveform =
    Array.isArray(extra?.waveform) && extra.waveform.length > 0
      ? extra.waveform
          .slice(0, 96)
          .map((n) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(1, Math.round(n * 1000) / 1000)) : 0))
      : undefined;
  const durationSec =
    typeof extra?.durationSec === "number" && Number.isFinite(extra.durationSec) && extra.durationSec >= 0
      ? Math.round(extra.durationSec * 100) / 100
      : undefined;

  const originalName = originalFilename(filename);
  const about = kind === "image" ? pictureAbout(buffer) : "";

  return {
    assetId,
    name: safeName,
    ...(originalName ? { originalName } : {}),
    mimeType: resolvedMime,
    sizeBytes: buffer.byteLength,
    kind,
    ...(about ? { about } : {}),
    ...(textExcerpt ? { textExcerpt } : {}),
    ...(waveform ? { waveform } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    createdAt: new Date().toISOString(),
  };
}

/**
 * The real path of one stored asset, confined to `<dataDir>/assets/` (no separators, no `..`,
 * no symlink out). Throws when the id is unsafe or the file is not there.
 */
export function resolveAssetPath(dataDir: string, assetId: string): string {
  if (
    !assetId ||
    assetId.includes("\0") ||
    assetId.includes("/") ||
    assetId.includes("\\") ||
    assetId.includes("..")
  ) {
    throw new Error(`Invalid assetId: ${assetId}`);
  }
  const safeId = path.basename(assetId);
  if (safeId !== assetId) {
    throw new Error(`Invalid assetId: ${assetId}`);
  }

  const assetsDir = path.join(path.resolve(dataDir), "assets");
  if (!fs.existsSync(assetsDir)) {
    throw new Error(`Asset not found: ${assetId}`);
  }
  const realAssetsDir = fs.realpathSync(assetsDir);
  const candidate = path.resolve(realAssetsDir, safeId);
  if (!fs.existsSync(candidate)) {
    throw new Error(`Asset not found: ${assetId}`);
  }
  const realTarget = fs.realpathSync(candidate);
  if (!realTarget.startsWith(realAssetsDir + path.sep)) {
    throw new Error(`Asset path escapes assets directory: ${assetId}`);
  }
  return realTarget;
}

export function readAssetBuffer(
  dataDir: string,
  assetId: string,
): {
  buffer: Buffer;
  mimeType: string;
  name: string;
  sizeBytes: number;
  filePath: string;
} {
  const realTarget = resolveAssetPath(dataDir, assetId);
  const buffer = fs.readFileSync(realTarget);
  const name = assetId.replace(/^[0-9a-f]{10}-/i, "") || assetId;
  const mimeType = inferMimeType(name);

  return {
    buffer,
    mimeType,
    name,
    sizeBytes: buffer.byteLength,
    filePath: realTarget,
  };
}

function isSafeIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => {
    if (!/^\d{1,3}$/.test(p)) return -1;
    return parseInt(p, 10);
  });
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b, c] = nums as [number, number, number, number];

  if (a === 0) return false; // 0.0.0.0/8
  if (a === 10) return false; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10 CGNAT
  if (a === 127) return false; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return false; // 169.254.0.0/16 link-local / IMDS
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return false; // 192.0.0.0/24
  if (a === 192 && b === 168) return false; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

function parseIpv6Groups(ip: string): number[] | null {
  let clean = ip.toLowerCase();
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);

  // Handle dotted IPv4 tail (e.g. ::ffff:127.0.0.1)
  const lastColon = clean.lastIndexOf(":");
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes(".")) {
    const v4 = clean.slice(lastColon + 1);
    const v4Parts = v4.split(".").map((p) => parseInt(p, 10));
    if (v4Parts.length !== 4 || v4Parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((v4Parts[0]! << 8) | v4Parts[1]!).toString(16);
    const lo = ((v4Parts[2]! << 8) | v4Parts[3]!).toString(16);
    clean = `${clean.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = clean.split("::");
  if (halves.length > 2) return null;

  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const segs = part.split(":");
    const out: number[] = [];
    for (const s of segs) {
      if (!/^[0-9a-f]{1,4}$/i.test(s)) return null;
      out.push(parseInt(s, 16));
    }
    return out;
  };

  const left = parsePart(halves[0]!);
  const right = halves.length === 2 ? parsePart(halves[1]!) : [];
  if (!left || !right) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

export function isSafePublicIp(ip: string): boolean {
  let clean = ip.trim();
  if (clean.startsWith("[") && clean.endsWith("]")) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);

  const ver = net.isIP(clean);
  if (ver === 4) {
    return isSafeIpv4(clean);
  }
  if (ver === 6) {
    const g = parseIpv6Groups(clean);
    if (!g) return false;
    // Unspecified ::
    if (g.every((x) => x === 0)) return false;
    // Loopback ::1
    if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return false;
    // Unique local fc00::/7
    if ((g[0]! & 0xfe00) === 0xfc00) return false;
    // Link-local fe80::/10
    if ((g[0]! & 0xffc0) === 0xfe80) return false;
    // Multicast ff00::/8
    if ((g[0]! & 0xff00) === 0xff00) return false;
    // Documentation 2001:db8::/32 & discard 100::/64
    if (g[0] === 0x2001 && g[1] === 0x0db8) return false;
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false;
    // IPv4-compatible ::/96 (e.g. [::127.0.0.1])
    if (
      g[0] === 0 &&
      g[1] === 0 &&
      g[2] === 0 &&
      g[3] === 0 &&
      g[4] === 0 &&
      g[5] === 0
    ) {
      const v4 = `${(g[6]! >> 8) & 0xff}.${g[6]! & 0xff}.${(g[7]! >> 8) & 0xff}.${g[7]! & 0xff}`;
      return isSafeIpv4(v4);
    }
    // IPv4-mapped ::ffff:0:0/96 & SIIT ::ffff:0:0:0/96
    if (
      g[0] === 0 &&
      g[1] === 0 &&
      g[2] === 0 &&
      g[3] === 0 &&
      ((g[4] === 0 && g[5] === 0xffff) || (g[4] === 0xffff && g[5] === 0))
    ) {
      const v4 = `${(g[6]! >> 8) & 0xff}.${g[6]! & 0xff}.${(g[7]! >> 8) & 0xff}.${g[7]! & 0xff}`;
      return isSafeIpv4(v4);
    }
    // 6to4 2002::/16 (embeds IPv4 in g[1..2])
    if (g[0] === 0x2002) {
      const v4 = `${(g[1]! >> 8) & 0xff}.${g[1]! & 0xff}.${(g[2]! >> 8) & 0xff}.${g[2]! & 0xff}`;
      return isSafeIpv4(v4);
    }
    // NAT64 well-known prefix 64:ff9b::/96
    if (
      g[0] === 0x0064 &&
      g[1] === 0xff9b &&
      g[2] === 0 &&
      g[3] === 0 &&
      g[4] === 0 &&
      g[5] === 0
    ) {
      const v4 = `${(g[6]! >> 8) & 0xff}.${g[6]! & 0xff}.${(g[7]! >> 8) & 0xff}.${g[7]! & 0xff}`;
      return isSafeIpv4(v4);
    }
    return true;
  }

  return false;
}

async function assertSafeUrl(
  rawUrl: string,
  opts: { allowLoopbackForTests?: boolean; isMockFetch?: boolean },
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Blocked unsupported URL protocol: ${parsed.protocol}`);
  }

  const host = trimEnds(parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ""), ".", false);
  if (!host) {
    throw new Error("URL hostname is empty");
  }

  const isLoopbackHost =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "::1";

  if (opts.allowLoopbackForTests && isLoopbackHost) {
    return parsed;
  }

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error(`Blocked private/local hostname (SSRF): ${host}`);
  }

  if (net.isIP(host)) {
    if (!isSafePublicIp(host)) {
      throw new Error(`Blocked non-public IP address (SSRF): ${host}`);
    }
    return parsed;
  }

  try {
    const records = await dns.promises.lookup(host, { all: true });
    if (records.length === 0 && !opts.isMockFetch) {
      throw new Error(`DNS lookup returned no addresses for ${host}`);
    }
    for (const rec of records) {
      if (!isSafePublicIp(rec.address)) {
        throw new Error(
          `Blocked private IP resolution (SSRF) for ${host} -> ${rec.address}`,
        );
      }
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (
      opts.isMockFetch &&
      (code === "ENOTFOUND" || code === "EAI_NONAME" || code === "EAI_AGAIN")
    ) {
      return parsed;
    }
    throw err;
  }

  return parsed;
}

async function fetchWithSafeRedirects(
  rawUrl: string,
  fetchFn: typeof fetch,
  opts: {
    allowLoopbackForTests?: boolean;
    isMockFetch?: boolean;
    /** Ends every hop; without it each hop has 10 seconds. */
    signal?: AbortSignal;
    /** Every address asked, the first and each a redirect names, must pass this. */
    only?: (url: string) => boolean;
    accept?: string;
  },
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (opts.only && !opts.only(currentUrl)) {
      throw new Error(`Not fetched from ${currentUrl}`);
    }
    await assertSafeUrl(currentUrl, opts);
    const response = await fetchFn(currentUrl, {
      redirect: "manual",
      signal: opts.signal ?? AbortSignal.timeout(10_000),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: opts.accept ?? "text/html,application/xhtml+xml,application/pdf,image/*,video/*,*/*;q=0.8",
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get("location");
      if (!loc) {
        return { response, finalUrl: currentUrl };
      }
      // A redirect's own body is never read.
      await response.body?.cancel().catch(() => {});
      if (hop === MAX_REDIRECTS) {
        throw new Error(`Too many redirects while unfurling ${rawUrl}`);
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }

    return { response, finalUrl: currentUrl };
  }
  throw new Error(`Too many redirects while unfurling ${rawUrl}`);
}

async function readResponseBufferWithLimit(
  response: Response,
  maxBytes: number,
  /** Keep the first maxBytes and stop reading, instead of refusing (a web page's <head>). */
  keepHead = false,
): Promise<Buffer> {
  const contentLen = response.headers.get("content-length");
  if (contentLen && !keepHead) {
    const declared = parseInt(contentLen, 10);
    if (!Number.isNaN(declared) && declared > maxBytes) {
      throw new Error(
        `Response exceeds maximum allowed size of ${maxBytes} bytes`,
      );
    }
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (keepHead) return Buffer.from(ab.slice(0, maxBytes));
    if (ab.byteLength > maxBytes) {
      throw new Error(
        `Response exceeds maximum allowed size of ${maxBytes} bytes`,
      );
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        if (keepHead) {
          chunks.push(value.subarray(0, value.byteLength - (total - maxBytes)));
          break;
        }
        throw new Error(
          `Response exceeds maximum allowed size of ${maxBytes} bytes`,
        );
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n: string) =>
      String.fromCharCode(parseInt(n, 10)),
    )
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  const metaTagRegex = /<meta\b[^>]*>/gi;
  const keySet = new Set(keys.map((k) => k.toLowerCase()));
  let m: RegExpExecArray | null;
  while ((m = metaTagRegex.exec(html)) !== null) {
    const tag = m[0]!;
    const propMatch = tag.match(
      /\b(?:property|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i,
    );
    const prop = (propMatch?.[1] ?? propMatch?.[2] ?? propMatch?.[3] ?? "")
      .trim()
      .toLowerCase();
    if (!keySet.has(prop)) continue;
    const contentMatch = tag.match(
      /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
    );
    const content = contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3];
    if (content && content.trim()) {
      return decodeHtmlEntities(content);
    }
  }
  return undefined;
}

function extractHtmlTitle(html: string): string | undefined {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (m?.[1]) {
    return decodeHtmlEntities(m[1]);
  }
  return undefined;
}

function extractAllMetaContents(html: string, keys: string[]): string[] {
  const metaTagRegex = /<meta\b[^>]*>/gi;
  const keySet = new Set(keys.map((k) => k.toLowerCase()));
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = metaTagRegex.exec(html)) !== null) {
    const tag = m[0]!;
    const propMatch = tag.match(
      /\b(?:property|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i,
    );
    const prop = (propMatch?.[1] ?? propMatch?.[2] ?? propMatch?.[3] ?? "")
      .trim()
      .toLowerCase();
    if (!keySet.has(prop)) continue;
    const contentMatch = tag.match(
      /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
    );
    const content = contentMatch?.[1] ?? contentMatch?.[2] ?? contentMatch?.[3];
    if (content && content.trim()) {
      out.push(decodeHtmlEntities(content));
    }
  }
  return out;
}

/** A post's video, fetched after the post is written: in the line of two, within the one limit. */
export interface LaterVideo {
  filename: string;
  isGif: boolean;
  /** The file's bytes, or null. `wanted` is asked when its turn comes and before each address; `stop` ends it. */
  download: (wanted: () => boolean, stop?: AbortSignal) => Promise<Buffer | null>;
}

interface UnfurlOpts {
  allowLoopbackForTests?: boolean;
  /** Given: a post's video is handed here and the post comes back without waiting for it. */
  later?: (video: LaterVideo) => void;
}

export const unfurlUrl: (
  dataDir: string,
  rawUrl: string,
  customFetch?: typeof fetch,
  opts?: UnfurlOpts,
) => Promise<UnfurledLink> = __SITE__
  ? async () => {
      throw new Error("URL unfurling requires the local Tinking server");
    }
  : async function unfurlUrlImpl(
      dataDir: string,
      rawUrl: string,
      customFetch?: typeof fetch,
      opts?: UnfurlOpts,
    ): Promise<UnfurledLink> {
  const fetchFn = customFetch ?? globalThis.fetch;
  const safeOpts = {
    allowLoopbackForTests: opts?.allowLoopbackForTests ?? false,
    isMockFetch: Boolean(customFetch),
  };
  const fetchedAt = new Date().toISOString();

  await assertSafeUrl(rawUrl, safeOpts);

  const cacheRemoteImage = async (imgUrl: string, baseUrl: string): Promise<string | null> => {
    try {
      const resolvedThumbUrl = new URL(imgUrl, baseUrl).toString();
      const thumbRes = await fetchWithSafeRedirects(resolvedThumbUrl, fetchFn, safeOpts);
      if (!thumbRes.response.ok) return null;
      const thumbCt = (thumbRes.response.headers.get("content-type") ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      const thumbPath = new URL(thumbRes.finalUrl).pathname;
      const thumbName = path.basename(thumbPath) || "preview.png";
      const thumbMime = thumbCt.startsWith("image/")
        ? thumbCt
        : inferMimeType(thumbName, "image/png");
      const thumbBuf = await readResponseBufferWithLimit(thumbRes.response, MAX_THUMB_UNFURL_BYTES);
      const thumbAsset = storeAssetBuffer(dataDir, thumbName, thumbMime, thumbBuf);
      return thumbAsset.assetId;
    } catch {
      return null;
    }
  };

  /** Tries the addresses in order and gives the first video's bytes; all of them within one time limit. */
  const downloadVideo = (addresses: string[], wanted: () => boolean = () => true, stop?: AbortSignal): Promise<Buffer | null> =>
    inVideoLine(async () => {
      const limit = AbortSignal.timeout(videoNet.limitMs);
      const signal = stop ? AbortSignal.any([limit, stop]) : limit;
      for (const a of addresses) {
        if (signal.aborted || !wanted()) break;
        let res: Response | undefined;
        try {
          res = (await fetchWithSafeRedirects(a, fetchFn, { ...safeOpts, signal, only: isXVideoAddress })).response;
          const ct = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
          if (res.ok && ct === "video/mp4") {
            const buf = await readResponseBufferWithLimit(res, MAX_VIDEO_UNFURL_BYTES);
            if (buf.byteLength > 0) return buf;
          }
        } catch {
          // refused below
        }
        // Given up: stop the body so no more bytes arrive.
        await res?.body?.cancel().catch(() => {});
      }
      return null;
    });

  const cacheRemoteVideo = async (addresses: string[], filenameHint: string, isGif = false): Promise<string | null> => {
    const filename = path.basename(filenameHint) || "video.mp4";
    if (opts?.later) {
      opts.later({ filename, isGif, download: (wanted, stop) => downloadVideo(addresses, wanted, stop) });
      return null;
    }
    const buf = await downloadVideo(addresses);
    try {
      return buf ? storeAssetBuffer(dataDir, filename, "video/mp4", buf).assetId : null;
    } catch {
      return null;
    }
  };

  const special = await tryUnfurlSpecialUrl(rawUrl, {
    dataDir,
    fetchedAt,
    decodeEntities: decodeHtmlEntities,
    cacheImage: cacheRemoteImage,
    cacheVideo: cacheRemoteVideo,
    fetchText: async (targetUrl: string, accept?: string) => {
      try {
        // Each redirect is checked as the first address is (C-O4).
        const { response: res } = await fetchWithSafeRedirects(targetUrl, fetchFn, {
          ...safeOpts,
          signal: AbortSignal.timeout(9_000),
          accept: accept || "application/json,text/xml,text/plain,*/*;q=0.8",
        });
        if (!res.ok) return null;
        const buf = await readResponseBufferWithLimit(res, MAX_HTML_UNFURL_BYTES, true);
        return buf.toString("utf8");
      } catch {
        return null;
      }
    },
  });
  if (special) {
    return special;
  }

  const { response, finalUrl } = await fetchWithSafeRedirects(
    rawUrl,
    fetchFn,
    safeOpts,
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch URL (${response.status}): ${rawUrl}`);
  }

  const parsedFinal = new URL(finalUrl);
  const domain = parsedFinal.hostname;
  const urlBaseName = path.basename(parsedFinal.pathname || "") || domain;
  const urlExt = path.extname(parsedFinal.pathname || "").toLowerCase();
  const rawCt = (response.headers.get("content-type") ?? "").toLowerCase();
  const mimeType = rawCt.split(";")[0]!.trim() || inferMimeType(urlBaseName, "text/html");

  const isHtmlMime = mimeType === "text/html" || mimeType === "application/xhtml+xml";

  // 1. Direct image (never treat text/html pages like Wikipedia /wiki/File:foo.jpg as raw image bytes!)
  if (mimeType.startsWith("image/") || (!isHtmlMime && IMAGE_EXTS.has(urlExt))) {
    const buf = await readResponseBufferWithLimit(response, MAX_IMAGE_UNFURL_BYTES);
    const resolvedMime = mimeType.startsWith("image/")
      ? mimeType
      : inferMimeType(urlBaseName, "image/png");
    const asset = storeAssetBuffer(dataDir, urlBaseName, resolvedMime, buf);
    return {
      url: rawUrl,
      domain,
      kind: "image",
      title: asset.name || domain,
      previewAssetId: asset.assetId,
      mimeType: resolvedMime,
      fetchedAt,
    };
  }

  // 2. Direct video
  if (mimeType.startsWith("video/") || (!isHtmlMime && VIDEO_EXTS.has(urlExt))) {
    const buf = await readResponseBufferWithLimit(response, MAX_VIDEO_UNFURL_BYTES);
    const resolvedMime = mimeType.startsWith("video/")
      ? mimeType
      : inferMimeType(urlBaseName, "video/mp4");
    const asset = storeAssetBuffer(dataDir, urlBaseName, resolvedMime, buf);
    return {
      url: rawUrl,
      domain,
      kind: "video",
      title: asset.name || domain,
      previewAssetId: asset.assetId,
      remoteMediaUrl: rawUrl,
      mimeType: resolvedMime,
      fetchedAt,
    };
  }

  // 2b. Direct PDF document
  if (mimeType === "application/pdf" || (!isHtmlMime && urlExt === ".pdf")) {
    const pdfName = urlBaseName.toLowerCase().endsWith(".pdf") ? urlBaseName : `${urlBaseName}.pdf`;
    try {
      const buf = await readResponseBufferWithLimit(response, MAX_PDF_UNFURL_BYTES);
      const asset = storeAssetBuffer(dataDir, pdfName, "application/pdf", buf);
      return {
        url: rawUrl,
        domain,
        kind: "pdf",
        title: asset.name || domain,
        previewAssetId: asset.assetId,
        remoteMediaUrl: finalUrl,
        mimeType: "application/pdf",
        fetchedAt,
      };
    } catch {
      return {
        url: rawUrl,
        domain,
        kind: "pdf",
        title: pdfName || domain,
        previewAssetId: null,
        remoteMediaUrl: finalUrl,
        mimeType: "application/pdf",
        fetchedAt,
      };
    }
  }

  // 2c. Direct audio file link
  if (mimeType.startsWith("audio/") || (!isHtmlMime && AUDIO_EXTS.has(urlExt))) {
    const buf = await readResponseBufferWithLimit(response, MAX_AUDIO_UNFURL_BYTES);
    const resolvedMime = mimeType.startsWith("audio/")
      ? mimeType
      : inferMimeType(urlBaseName, "audio/mpeg");
    const asset = storeAssetBuffer(dataDir, urlBaseName, resolvedMime, buf);
    return {
      url: rawUrl,
      domain,
      kind: "embed_audio",
      title: asset.name || domain,
      previewAssetId: asset.assetId,
      remoteMediaUrl: finalUrl,
      mimeType: resolvedMime,
      fetchedAt,
    };
  }

  // 3. HTML / Webpage
  // A long HTML page (a Wikipedia article) still unfurls: its title and preview sit in the first
  // bytes. Anything else over the limit (a large PDF, an archive) is refused as before.
  const keepHead = mimeType === "text/html" || mimeType === "application/xhtml+xml";
  const htmlBuf = await readResponseBufferWithLimit(response, MAX_HTML_UNFURL_BYTES, keepHead);
  const html = htmlBuf.toString("utf8");

  const title =
    extractMetaContent(html, ["og:title", "twitter:title"]) ??
    extractHtmlTitle(html) ??
    domain;
  const description = extractMetaContent(html, [
    "og:description",
    "twitter:description",
    "description",
  ]);
  const siteName = extractMetaContent(html, ["og:site_name"]);
  const ogImage = extractMetaContent(html, ["og:image", "twitter:image"]);
  const ogVideo = extractMetaContent(html, ["og:video", "og:video:url"]);

  const previewAssetId = ogImage ? await cacheRemoteImage(ogImage, finalUrl) : null;

  let safeRemoteVideoUrl: string | undefined;
  if (ogVideo) {
    try {
      const candidateVideo = new URL(ogVideo, finalUrl).toString();
      await assertSafeUrl(candidateVideo, safeOpts);
      safeRemoteVideoUrl = candidateVideo;
    } catch {
      safeRemoteVideoUrl = undefined;
    }
  }

  // 3a. Instagram post/reel HTML OpenGraph promotion -> native social post card
  const cleanDomain = domain.toLowerCase().replace(/^www\./, "");
  if (cleanDomain === "instagram.com" && /^\/(?:p|reel|tv)\//.test(parsedFinal.pathname)) {
    const handleMatch = title.match(/\(@([A-Za-z0-9._]+)\)/);
    // Not linear: these read the rest again from each "on Instagram" and each quote mark. They run only
    // in the owner's own engine, on a page it fetched and capped at 512 KB, never on a published page.
    const authorName = title.split("(@")[0]?.replace(/on Instagram:?.*$/i, "").trim() || "Instagram";
    const quoteMatch = (description || title).match(/["""]([\s\S]+)["""]$/);
    const postText = quoteMatch?.[1]?.trim() || description || title;
    const social: SocialPostMeta = {
      platform: "instagram",
      authorName,
      ...(handleMatch?.[1] ? { authorHandle: `@${handleMatch[1]}` } : {}),
      text: postText,
    };
    return {
      url: rawUrl,
      domain,
      kind: "social",
      title,
      description: postText,
      siteName: "Instagram",
      previewAssetId,
      social,
      mimeType: "text/html",
      fetchedAt,
    };
  }

  // 3b. Highwire Press academic meta tags (Nature, Science, IEEE, ACM, bioRxiv, medRxiv) -> citation card
  const citeTitle = extractMetaContent(html, ["citation_title", "dc.title"]);
  const citeAuthors = extractAllMetaContents(html, ["citation_author", "dc.creator"]);
  const citeDoi = extractMetaContent(html, ["citation_doi", "prism.doi"]);
  if (citeTitle && citeAuthors.length > 0 && citeDoi) {
    const citeDate = extractMetaContent(html, ["citation_publication_date", "citation_date", "citation_year"]) || "";
    const year = citeDate.match(/\b(19|20)\d{2}\b/)?.[0];
    const venue = extractMetaContent(html, ["citation_journal_title", "citation_conference_title"]) || siteName;
    const pdfUrl = extractMetaContent(html, ["citation_pdf_url"]);
    const abstract = extractMetaContent(html, ["citation_abstract", "dc.description"]) || description;
    const { apa, bibtex } = buildCitationStrings({
      source: "doi",
      identifier: citeDoi,
      title: citeTitle,
      authors: citeAuthors,
      year,
      venue,
      url: rawUrl,
    });
    const citation: CitationMeta = {
      source: "doi",
      identifier: citeDoi,
      title: citeTitle,
      authors: citeAuthors,
      ...(year ? { year } : {}),
      ...(venue ? { venue } : {}),
      ...(abstract ? { abstract } : {}),
      ...(pdfUrl ? { pdfUrl } : {}),
      apa,
      bibtex,
    };
    return {
      url: rawUrl,
      domain,
      kind: "citation",
      title: citeTitle,
      ...(abstract ? { description: abstract.slice(0, 360) } : {}),
      ...(venue ? { siteName: venue } : {}),
      previewAssetId,
      citation,
      mimeType: "text/html",
      fetchedAt,
    };
  }

  const readableText = extractReadableArticleText(html, decodeHtmlEntities, MAX_READABLE_ARTICLE_CHARS);

  return {
    url: rawUrl,
    domain,
    kind: "webpage",
    title,
    ...(description ? { description } : {}),
    ...(siteName ? { siteName } : {}),
    previewAssetId,
    ...(safeRemoteVideoUrl ? { remoteMediaUrl: safeRemoteVideoUrl } : {}),
    ...(readableText ? { readableText } : {}),
    mimeType: "text/html",
    fetchedAt,
  };
}
