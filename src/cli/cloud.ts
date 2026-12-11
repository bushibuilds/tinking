// The publishing client (contract section 7): the two files in the data folder, and the calls
// to the service of section 3. Used by the CLI commands and by the local doors in web.ts.
// Never reachable from an AI: nothing here is an MCP tool or a sync action.
//
// The key lives only in cloud.json (mode 0600). It is never printed, never logged, and never
// part of an error message.
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { FieldStore } from "../engine/index.js";
import {
  PUBLISH_LIMITS,
  PublishRefusal,
  parsePublished,
  publishedFiles,
  toPublished,
  utf8Bytes,
  type PublishReport,
  type PublishedField,
  type PublishedFileRef,
} from "../engine/published.js";
import { fieldPictureSvg } from "../engine/picture.js";
import type { FieldDocument } from "../types.js";

export const DEFAULT_API = "https://tinking.app";
export const SIGN_IN_FIRST = "Sign in first: tinking login --key <your key>";

const HANDLE_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const FIELD_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const ASSET_RE = /^[0-9a-f]{10}-[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
const BAD_LINK = "That is not a Tinking link. A link looks like https://tinking.app/@tink/a-field.";

/** Request timeouts. Tests may shorten them. */
export const cloudNet = { timeoutMs: 30_000, uploadTimeoutMs: 300_000 };

/** A refusal with a plain sentence. `status` is what a local door answers with. */
export class CloudRefusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface CloudConfig {
  api: string;
  key: string;
  handle: string;
}

export interface PublishedEntry {
  url: string;
  handle: string;
  slug: string;
  listed: boolean;
  publishedAt: string;
  revision: number;
}

// ---------------------------------------------------------------------------------------------
// The two files

const cloudPath = (dataDir: string) => path.join(path.resolve(dataDir), "cloud.json");
const publishedPath = (dataDir: string) => path.join(path.resolve(dataDir), "published.json");

function writeAtomic(file: string, text: string, mode: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, { encoding: "utf8", mode });
  fs.chmodSync(tmp, mode);
  fs.renameSync(tmp, file);
  fs.chmodSync(file, mode);
}

/** The sign-in, or null when there is none (or it cannot be read). */
export function readCloud(dataDir: string): CloudConfig | null {
  let j: unknown;
  try {
    j = JSON.parse(fs.readFileSync(cloudPath(dataDir), "utf8"));
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;
  const { api, key, handle } = j as Record<string, unknown>;
  if (typeof api !== "string" || typeof key !== "string" || typeof handle !== "string") return null;
  if (!key || !HANDLE_RE.test(handle)) return null;
  try {
    return { api: normalizeApi(api), key, handle };
  } catch {
    return null;
  }
}

export function writeCloud(dataDir: string, cfg: CloudConfig): void {
  writeAtomic(cloudPath(dataDir), `${JSON.stringify({ api: cfg.api, key: cfg.key, handle: cfg.handle }, null, 2)}\n`, 0o600);
}

export function readPublished(dataDir: string): Record<string, PublishedEntry> {
  const out: Record<string, PublishedEntry> = Object.create(null);
  let j: unknown;
  try {
    j = JSON.parse(fs.readFileSync(publishedPath(dataDir), "utf8"));
  } catch {
    return out;
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) return out;
  for (const [field, e] of Object.entries(j as Record<string, unknown>)) {
    if (!FIELD_ID_RE.test(field) || !e || typeof e !== "object") continue;
    const x = e as Record<string, unknown>;
    if (typeof x.url !== "string" || typeof x.handle !== "string" || typeof x.slug !== "string") continue;
    out[field] = {
      url: x.url,
      handle: x.handle,
      slug: x.slug,
      listed: x.listed === true,
      publishedAt: typeof x.publishedAt === "string" ? x.publishedAt : "",
      revision: typeof x.revision === "number" ? x.revision : -1,
    };
  }
  return out;
}

/** Sets (or, with null, removes) one Field's entry. Written atomically. */
export function writePublishedEntry(dataDir: string, field: string, entry: PublishedEntry | null): void {
  const all = readPublished(dataDir);
  if (entry) all[field] = entry;
  else delete all[field];
  const plain: Record<string, PublishedEntry> = {};
  for (const k of Object.keys(all).sort()) plain[k] = all[k]!;
  writeAtomic(publishedPath(dataDir), `${JSON.stringify(plain, null, 2)}\n`, 0o644);
}

// ---------------------------------------------------------------------------------------------
// Addresses

const isLocalHost = (host: string) => LOCAL_HOSTS.has(host);

/** The service's origin: https, or http only on this computer. */
export function normalizeApi(api: string): string {
  let u: URL;
  try {
    u = new URL(api.trim());
  } catch {
    throw new CloudRefusal(400, "That is not a web address.");
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocalHost(u.hostname))) {
    throw new CloudRefusal(400, "The service address must start with https://.");
  }
  if (u.username || u.password || (u.pathname !== "/" && u.pathname !== "") || u.search || u.hash) {
    throw new CloudRefusal(400, "The service address is only its origin, like https://tinking.app.");
  }
  return u.origin;
}

export function parseLink(link: string): { origin: string; handle: string; slug: string } {
  const raw = String(link ?? "").trim();
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new CloudRefusal(400, BAD_LINK);
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocalHost(u.hostname))) throw new CloudRefusal(400, BAD_LINK);
  // The link exactly as written: no query, no fragment, no user, no dots the parser folded away.
  if (u.username || u.password || u.search || u.hash || raw !== `${u.origin}${u.pathname}`) throw new CloudRefusal(400, BAD_LINK);
  const m = /^\/@([^/]+)\/([^/]+)$/.exec(u.pathname);
  if (!m || !HANDLE_RE.test(m[1]!) || !SLUG_RE.test(m[2]!)) throw new CloudRefusal(400, BAD_LINK);
  return { origin: u.origin, handle: m[1]!, slug: m[2]! };
}

// ---------------------------------------------------------------------------------------------
// Talking to the service

interface Answer {
  status: number;
  bytes: Uint8Array;
  headers: Headers;
}

function scrub(message: string, key?: string): string {
  return key && key.length >= 4 ? message.split(key).join("…") : message;
}

/** Reads a body, refusing the moment it passes `cap` bytes. */
async function readCapped(res: Response, cap: number, sentence: string): Promise<Uint8Array> {
  const len = res.headers.get("content-length");
  if (len !== null && Number(len) > cap) {
    try {
      await res.body?.cancel();
    } catch {
      // ignore
    }
    throw new CloudRefusal(413, sentence);
  }
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      throw new CloudRefusal(413, sentence);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

interface CallOpts {
  key?: string;
  body?: Uint8Array | string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  cap?: number;
  capSentence?: string;
}

/** One request, no redirects followed, with a timeout and one retry on a network error. */
async function call(url: string, method: string, o: CallOpts = {}): Promise<Answer> {
  const host = new URL(url).host;
  const headers: Record<string, string> = { ...(o.headers ?? {}) };
  if (o.key) headers.authorization = `Bearer ${o.key}`;
  const timeoutMs = o.timeoutMs ?? cloudNet.timeoutMs;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        headers,
        ...(o.body !== undefined ? { body: o.body as unknown as BodyInit } : {}),
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const bytes = await readCapped(res, o.cap ?? 4_000_000, o.capSentence ?? "The service sent more than expected.");
      return { status: res.status, bytes, headers: res.headers };
    } catch (e) {
      if (e instanceof CloudRefusal) throw e;
      const name = (e as { name?: string })?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        throw new CloudRefusal(504, `${host} did not answer in time.`);
      }
      if (attempt === 0) continue;
      throw new CloudRefusal(502, `Could not reach ${host}.`);
    }
  }
}

function jsonOf(a: Answer): Record<string, unknown> | null {
  try {
    const j = JSON.parse(new TextDecoder().decode(a.bytes));
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The service's own sentence, or a plain one. */
function failure(a: Answer, key?: string): CloudRefusal {
  const j = jsonOf(a);
  let sentence = j && typeof j.error === "string" && j.error.trim() ? j.error.trim().slice(0, 300) : "";
  if (!sentence) {
    sentence = a.status >= 300 && a.status < 400 ? "The service answered with a move elsewhere, which is not followed." : `The service answered ${a.status}.`;
  }
  const status = a.status >= 400 && a.status < 500 ? a.status : 502;
  return new CloudRefusal(status, scrub(sentence, key));
}

function requireCloud(dataDir: string): CloudConfig {
  const cfg = readCloud(dataDir);
  if (!cfg) throw new CloudRefusal(409, SIGN_IN_FIRST);
  return cfg;
}

// ---------------------------------------------------------------------------------------------
// Sign in

export async function login(dataDir: string, opts: { key: string; api?: string }): Promise<string> {
  const api = normalizeApi(opts.api ?? DEFAULT_API);
  const key = String(opts.key ?? "").trim();
  if (!/^[\x21-\x7e]{1,512}$/.test(key)) throw new CloudRefusal(400, "That key was not accepted.");
  const a = await call(`${api}/api/me`, "GET", { key });
  if (a.status === 401 || a.status === 403) throw new CloudRefusal(401, "That key was not accepted.");
  if (a.status !== 200) throw failure(a, key);
  const handle = jsonOf(a)?.handle;
  if (typeof handle !== "string" || !HANDLE_RE.test(handle)) throw new CloudRefusal(502, "The service did not say whose key it is.");
  writeCloud(dataDir, { api, key, handle });
  return handle;
}

// ---------------------------------------------------------------------------------------------
// Publish

const mbText = (n: number) => `${String(Math.round(n / 100_000) / 10).replace(/\.0$/, "")} MB`;

function loadField(store: FieldStore, field: string): FieldDocument {
  if (typeof field !== "string" || !FIELD_ID_RE.test(field) || !store.fieldExists(field)) {
    throw new CloudRefusal(404, `There is no Field called ${JSON.stringify(String(field ?? "")).slice(0, 90)}.`);
  }
  return store.loadReadOnly(field);
}

/** A copy of the document without references to files that are not on this computer. */
function withoutMissingFiles(store: FieldStore, doc: FieldDocument): FieldDocument {
  const copy = structuredClone(doc) as FieldDocument;
  const here = new Map<string, boolean>();
  const has = (id: string) => {
    if (!here.has(id)) here.set(id, store.hasAsset(id));
    return here.get(id)!;
  };
  for (const c of copy.cards) {
    const m = c.meta;
    if (!m) continue;
    if (Array.isArray(m.attachments)) m.attachments = m.attachments.filter((a) => a && typeof a.assetId === "string" && has(a.assetId));
    if (m.unfurls && typeof m.unfurls === "object") {
      for (const u of Object.values(m.unfurls)) {
        if (!u || typeof u !== "object") continue;
        if (typeof u.previewAssetId === "string" && !has(u.previewAssetId)) u.previewAssetId = null;
        const social = u.social as { videoAssetId?: unknown } | undefined;
        if (social && typeof social.videoAssetId === "string" && !has(social.videoAssetId)) delete social.videoAssetId;
      }
    }
  }
  return copy;
}

interface Prepared {
  cfg: CloudConfig;
  slug: string;
  url: string;
  field: PublishedField;
  files: PublishedFileRef[];
  report: PublishReport;
  revision: number;
}

function prepare(store: FieldStore, dataDir: string, fieldId: string): Prepared {
  const cfg = requireCloud(dataDir);
  const doc = loadField(store, fieldId);
  let out: ReturnType<typeof toPublished>;
  try {
    out = toPublished(withoutMissingFiles(store, doc));
  } catch (e) {
    if (e instanceof PublishRefusal) throw new CloudRefusal(400, e.message);
    throw e;
  }
  const { field, files, report } = out;

  // The real size and type of each file, from the stored file.
  for (const f of files) {
    const a = store.getAsset(f.assetId);
    f.sizeBytes = a.buffer.byteLength;
    if (a.mimeType && a.mimeType !== "application/octet-stream") f.mimeType = a.mimeType;
  }
  report.files = files;
  report.fileBytes = files.reduce((n, f) => n + f.sizeBytes, 0);

  for (const f of files) {
    if (f.sizeBytes > PUBLISH_LIMITS.fileBytes) {
      throw new CloudRefusal(413, `The file ${f.name} is ${mbText(f.sizeBytes)}. A published Field can carry files up to ${mbText(PUBLISH_LIMITS.fileBytes)}.`);
    }
  }
  if (files.length > PUBLISH_LIMITS.files) {
    throw new CloudRefusal(413, `This Field points at ${files.length} files. A published Field can carry up to ${PUBLISH_LIMITS.files}.`);
  }
  if (report.fileBytes > PUBLISH_LIMITS.totalBytes) {
    throw new CloudRefusal(413, `Its files come to ${mbText(report.fileBytes)}. A published Field can carry up to ${mbText(PUBLISH_LIMITS.totalBytes)} of files in all.`);
  }
  if (report.docBytes > PUBLISH_LIMITS.docBytes) {
    let big = field.cards[0];
    let bigN = -1;
    for (const c of field.cards) {
      const n = utf8Bytes(JSON.stringify(c));
      if (n > bigN) {
        bigN = n;
        big = c;
      }
    }
    const first = (big?.text ?? "").trim().split("\n", 1)[0]!.slice(0, 60);
    throw new CloudRefusal(
      413,
      `This Field comes to ${mbText(report.docBytes)}, most of it in the Tink "${first}". A published Field can be at most ${mbText(PUBLISH_LIMITS.docBytes)}.`,
    );
  }

  const entry = readPublished(dataDir)[fieldId];
  const slug = entry && entry.handle === cfg.handle && SLUG_RE.test(entry.slug) ? entry.slug : field.name;
  if (!SLUG_RE.test(slug)) throw new CloudRefusal(400, "This Field's name cannot be made into a link.");
  return { cfg, slug, url: `${cfg.api}/@${cfg.handle}/${slug}`, field, files, report, revision: doc.revision ?? 0 };
}

/** What the Publish dialog shows: the link, the report, the kernel's picture of the board, and the title it goes up under. */
export function previewPublish(
  store: FieldStore,
  dataDir: string,
  field: string,
): { url: string; report: PublishReport; picture: string; title: string } {
  const p = prepare(store, dataDir, field);
  return { url: p.url, report: p.report, picture: fieldPictureSvg(p.field), title: p.field.title };
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const isPng = (b: Uint8Array) => b.byteLength >= 8 && PNG_MAGIC.every((x, i) => b[i] === x);

export async function publish(
  store: FieldStore,
  dataDir: string,
  fieldId: string,
  opts: { listed: boolean; picturePng?: Uint8Array | null },
): Promise<{ url: string }> {
  const p = prepare(store, dataDir, fieldId);
  const { cfg } = p;
  const base = `${cfg.api}/api/f/${p.cfg.handle}/${p.slug}`;
  const key = cfg.key;
  const json = (v: unknown) => ({ body: JSON.stringify(v), headers: { "content-type": "application/json" } });

  const bytes = new Map<string, { buf: Uint8Array; sha: string; ref: PublishedFileRef }>();
  for (const f of p.files) {
    const buf = new Uint8Array(store.getAsset(f.assetId).buffer);
    bytes.set(f.assetId, { buf, sha: sha256(buf), ref: f });
  }

  const upload = async (assetId: string) => {
    const b = bytes.get(assetId);
    if (!b) throw new CloudRefusal(502, `The service asked for a file this Field does not hold (${assetId.slice(0, 60)}).`);
    const a = await call(`${base}/files/${encodeURIComponent(assetId)}`, "PUT", {
      key,
      body: b.buf,
      headers: { "content-type": b.ref.mimeType, "x-sha256": b.sha },
      timeoutMs: cloudNet.uploadTimeoutMs,
    });
    if (a.status !== 204 && a.status !== 200) throw failure(a, key);
  };

  if (bytes.size) {
    const files = [...bytes.values()].map((b) => ({ assetId: b.ref.assetId, sha256: b.sha, sizeBytes: b.buf.byteLength, mimeType: b.ref.mimeType }));
    const a = await call(`${base}/files/check`, "POST", { key, ...json({ files }) });
    if (a.status !== 200) throw failure(a, key);
    const need = jsonOf(a)?.need;
    if (!Array.isArray(need)) throw new CloudRefusal(502, "The service did not say which files it needs.");
    for (const id of need) if (typeof id === "string") await upload(id);
  }

  const png = opts.picturePng;
  if (png && png.byteLength <= PUBLISH_LIMITS.pictureBytes && isPng(png)) {
    const a = await call(`${base}/picture`, "PUT", { key, body: png, headers: { "content-type": "image/png" }, timeoutMs: cloudNet.uploadTimeoutMs });
    if (a.status !== 204 && a.status !== 200) throw failure(a, key);
  }

  const sendDoc = () => call(base, "PUT", { key, ...json({ field: p.field, listed: opts.listed === true }), timeoutMs: cloudNet.uploadTimeoutMs });
  let a = await sendDoc();
  if (a.status === 409) {
    const missing = jsonOf(a)?.missing;
    if (!Array.isArray(missing)) throw failure(a, key);
    for (const id of missing) if (typeof id === "string") await upload(id);
    a = await sendDoc();
  }
  if (a.status !== 200) throw failure(a, key);
  // The link is ours: the address the service answers with is never stored, shown or opened.
  const url = p.url;

  const before = readPublished(dataDir)[fieldId];
  writePublishedEntry(dataDir, fieldId, {
    url,
    handle: cfg.handle,
    slug: p.slug,
    listed: opts.listed === true,
    publishedAt: before && before.slug === p.slug && before.publishedAt ? before.publishedAt : new Date().toISOString(),
    revision: p.revision,
  });
  return { url };
}

export async function unpublish(store: FieldStore, dataDir: string, fieldId: string): Promise<void> {
  const cfg = requireCloud(dataDir);
  const entry = readPublished(dataDir)[fieldId];
  if (!entry) {
    loadField(store, fieldId);
    throw new CloudRefusal(400, "This Field is not published.");
  }
  const a = await call(`${cfg.api}/api/f/${entry.handle}/${entry.slug}`, "DELETE", { key: cfg.key });
  if (a.status !== 204 && a.status !== 200 && a.status !== 404) throw failure(a, cfg.key);
  writePublishedEntry(dataDir, fieldId, null);
}

/** The answer of the local door GET /api/cloud: never the key. */
export function cloudStatus(
  store: FieldStore,
  dataDir: string,
  fieldId?: string,
):
  | { configured: false }
  | { configured: true; handle: string; host: string; link?: { url: string; listed: boolean; publishedAt: string; changed: boolean } } {
  const cfg = readCloud(dataDir);
  if (!cfg) return { configured: false };
  const out: { configured: true; handle: string; host: string; link?: { url: string; listed: boolean; publishedAt: string; changed: boolean } } = {
    configured: true,
    handle: cfg.handle,
    host: new URL(cfg.api).host,
  };
  const entry = fieldId && FIELD_ID_RE.test(fieldId) ? readPublished(dataDir)[fieldId] : undefined;
  if (entry) {
    const revision = store.fieldExists(fieldId!) ? (store.loadReadOnly(fieldId!).revision ?? 0) : -1;
    out.link = { url: entry.url, listed: entry.listed, publishedAt: entry.publishedAt, changed: revision !== entry.revision };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Open a link

/** GET with redirects followed only on the same origin. */
async function getSameOrigin(url: string, origin: string, o: CallOpts): Promise<Answer> {
  let at = url;
  for (let hops = 0; hops < 4; hops++) {
    const a = await call(at, "GET", o);
    if (a.status < 300 || a.status >= 400) return a;
    const loc = a.headers.get("location");
    if (!loc) return a;
    const next = new URL(loc, at);
    if (next.origin !== origin) return a;
    at = next.href;
  }
  throw new CloudRefusal(502, "The service kept moving the address.");
}

/**
 * Fetches a shared Field and its files and imports it as a new Field. Every Tink arrives authored
 * "imported" and automatic runs are paused (importPublished). A file whose bytes do not give the
 * id it is named by is not stored (the Tink says it is missing). Returns the new Field's id.
 */
export async function openLink(store: FieldStore, link: string): Promise<string> {
  const { origin, handle, slug } = parseLink(link);
  const tooBig = "That Field is larger than a published Field can be.";
  const a = await getSameOrigin(`${origin}/api/f/${handle}/${slug}`, origin, {
    cap: PUBLISH_LIMITS.docBytes + 4096,
    capSentence: tooBig,
  });
  if (a.status === 404) throw new CloudRefusal(404, "This Field is not here. It may have been taken down.");
  if (a.status !== 200) throw failure(a);
  const j = jsonOf(a);
  if (!j || !j.field) throw new CloudRefusal(400, "That link did not give a Field.");
  let p: PublishedField;
  try {
    p = parsePublished(j.field);
  } catch (e) {
    if (e instanceof PublishRefusal) throw new CloudRefusal(400, e.message);
    throw e;
  }

  let total = 0;
  const ids = publishedFiles(p).slice(0, PUBLISH_LIMITS.files);
  const mimeOf = new Map<string, string>();
  for (const c of p.cards) for (const att of c.meta?.attachments ?? []) mimeOf.set(att.assetId, att.mimeType);
  for (const id of ids) {
    if (!ASSET_RE.test(id) || store.hasAsset(id)) continue;
    let bytes: Uint8Array;
    try {
      const f = await getSameOrigin(`${origin}/api/f/${handle}/${slug}/files/${encodeURIComponent(id)}`, origin, {
        cap: Math.min(PUBLISH_LIMITS.fileBytes, PUBLISH_LIMITS.totalBytes - total),
        capSentence: "too big",
        timeoutMs: cloudNet.uploadTimeoutMs,
      });
      if (f.status !== 200) continue;
      bytes = f.bytes;
    } catch {
      continue; // left missing
    }
    // The id begins with the bytes' own hash: anything else is not that file.
    if (createHash("sha256").update(bytes).digest("hex").slice(0, 10) !== id.slice(0, 10)) continue;
    total += bytes.byteLength;
    try {
      store.storeAssetExact(id, mimeOf.get(id) ?? "application/octet-stream", Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    } catch {
      // left missing
    }
  }

  return store.importPublished(p, slug).id;
}

// ---------------------------------------------------------------------------------------------
// The report in the Publish dialog's words, as short plain lines (for the CLI)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A size as the dialog shows it: `6 KB`, `6.2 MB`. */
export function sizeText(n: number): string {
  if (n < 1_000_000) return `${Math.max(1, Math.round(n / 1000))} KB`;
  return mbText(n);
}

export function publishReportLines(r: PublishReport): string[] {
  const rows: Array<[string, string]> = [];
  const tinks = plural(r.tinks, "Tink", "Tinks");
  rows.push([r.wires ? `${tinks} and ${plural(r.wires, "wire", "wires")}, as they look now` : `${tinks}, as they look now`, sizeText(r.docBytes)]);
  rows.push(r.files.length ? [plural(r.files.length, "picture or file", "pictures and files"), sizeText(r.fileBytes)] : ["No pictures or files", ""]);
  if (r.tables) rows.push([r.tables === 1 ? "1 table, with its last results" : `${r.tables} tables, with their last results`, ""]);
  if (r.chats) rows.push([`${plural(r.chats, "chat", "chats")}, with ${r.chats === 1 ? "its" : "their"} messages`, ""]);
  const width = Math.max(...rows.map(([a]) => a.length)) + 3;
  const lines = ["What goes up", ...rows.map(([a, b]) => `  ${b ? a.padEnd(width) + b : a}`)];
  lines.push("What stays on this computer", "  Run history, costs and AI sessions");
  if (r.commandOutputsLeftOut) lines.push(`  What ${plural(r.commandOutputsLeftOut, "command Tink", "command Tinks")} printed`);
  if (r.derivedOutputsLeftOut) lines.push(`  What ${plural(r.derivedOutputsLeftOut, "Tink", "Tinks")} made from that`);
  lines.push("  Every other Field");
  for (const kind of ["path", "key"] as const) {
    const ws = r.warnings.filter((w) => w.kind === kind);
    if (!ws.length) continue;
    const head =
      kind === "path"
        ? `${plural(ws.length, "Tink names", "Tinks name")} a folder on your computer`
        : `${plural(ws.length, "Tink holds", "Tinks hold")} something that looks like a key`;
    lines.push(`${head}: ${ws.map((w) => JSON.stringify(w.first.split("\n", 1)[0])).join(", ")}`);
  }
  return lines;
}
