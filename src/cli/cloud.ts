// The publishing client (contract section 7): the two files in the data folder, and the calls
// to the service of section 3. Used by the CLI commands and by the local doors in web.ts.
// Never reachable from an AI: nothing here is an MCP tool or a sync action.
//
// The key lives only in cloud.json (mode 0600). It is never printed, never logged, and never
// part of an error message.
import { spawn as nodeSpawn } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { FieldStore } from "../engine/index.js";
import {
  PUBLISH_LIMITS,
  PublishRefusal,
  idOfBytes,
  parsePublished,
  publishedFiles,
  renameFiles,
  toPublished,
  utf8Bytes,
  type PublishReport,
  type PublishedField,
  type PublishedFileRef,
} from "../engine/published.js";
import { fieldPictureSvg } from "../engine/picture.js";
import type { FieldDocument } from "../types.js";

export const DEFAULT_API = "https://tinking.app";
export const SIGN_IN_FIRST = "Sign in first: tinking login";
/** What `tinking allow` says when only a sign-in by name and password is kept. */
export const NEEDS_OWNER_KEY = "tinking allow needs the owner key: tinking login --key <your key> (or set TINKING_KEY).";
/** What a command says when the service no longer knows the kept session. */
export const SESSION_ENDED = "Your sign-in has ended: tinking login.";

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
  /** The owner key, or "" when there is none. A sign-in by name and password keeps it. */
  key: string;
  /** The handle the commands act as: the session's when there is one, else the key's. */
  handle: string;
  /** The session token from a sign-in by name and password (sent as the service's session cookie). When
   * present, it is what publish, plan and the other account commands use. */
  session?: string;
  /** The key's own handle, kept when a session for another handle is the one in use. */
  keyHandle?: string;
}

/** What a request carries: the session when there is one, else the key. */
function auth(cfg: CloudConfig): { key?: string; session?: string } {
  return cfg.session ? { session: cfg.session } : { key: cfg.key };
}
/** The secret a message must never repeat. */
const secretOf = (cfg: CloudConfig | null | undefined) => (cfg ? cfg.session || cfg.key : undefined);
/** A refusal; a session the service no longer knows says so plainly. */
function refused(a: Answer, cfg: CloudConfig): CloudRefusal {
  if (cfg.session && a.status === 401) return new CloudRefusal(401, SESSION_ENDED);
  return failure(a, secretOf(cfg));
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

export function writeAtomic(file: string, text: string, mode: number): void {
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
  const { api, key, handle, session, keyHandle } = j as Record<string, unknown>;
  if (typeof api !== "string" || typeof key !== "string" || typeof handle !== "string") return null;
  const hasSession = typeof session === "string" && /^[0-9a-f]{64}$/.test(session);
  if ((!key && !hasSession) || !HANDLE_RE.test(handle)) return null;
  const kh = key && typeof keyHandle === "string" && HANDLE_RE.test(keyHandle) ? keyHandle : undefined;
  try {
    return { api: normalizeApi(api), key, handle, ...(hasSession ? { session: session as string } : {}), ...(kh ? { keyHandle: kh } : {}) };
  } catch {
    return null;
  }
}

export function writeCloud(dataDir: string, cfg: CloudConfig): void {
  const out = { api: cfg.api, key: cfg.key, handle: cfg.handle, ...(cfg.session ? { session: cfg.session } : {}), ...(cfg.key && cfg.keyHandle ? { keyHandle: cfg.keyHandle } : {}) };
  writeAtomic(cloudPath(dataDir), `${JSON.stringify(out, null, 2)}\n`, 0o600);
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

export interface Answer {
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

export interface CallOpts {
  key?: string;
  /** A session from a sign-in by name and password: sent as the service's cookie, with its Origin. */
  session?: string;
  body?: Uint8Array | string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  cap?: number;
  capSentence?: string;
}

/** One request, no redirects followed, with a timeout and one retry on a network error. */
export async function call(url: string, method: string, o: CallOpts = {}): Promise<Answer> {
  const host = new URL(url).host;
  const headers: Record<string, string> = { ...(o.headers ?? {}) };
  if (o.key) headers.authorization = `Bearer ${o.key}`;
  if (o.session) {
    headers.cookie = `__Host-tinking=${o.session}`;
    headers.origin = new URL(url).origin;
  }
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

export function jsonOf(a: Answer): Record<string, unknown> | null {
  try {
    const j = JSON.parse(new TextDecoder().decode(a.bytes));
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The service's sentence as plain text on one line: control characters (which could drive the
 * terminal) become spaces, runs of spaces become one. The key comes out before the cut, so no
 * part of it can be left on the screen by cutting through it.
 */
export function plainSentence(text: string, key?: string): string {
  return scrub(text, key)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, 300)
    .trim();
}

/** The service's own sentence, or a plain one. */
export function failure(a: Answer, key?: string): CloudRefusal {
  const j = jsonOf(a);
  let sentence = j && typeof j.error === "string" ? plainSentence(j.error, key) : "";
  if (!sentence) {
    sentence = a.status >= 300 && a.status < 400 ? "The service answered with a move elsewhere, which is not followed." : `The service answered ${a.status}.`;
  }
  const status = a.status >= 400 && a.status < 500 ? a.status : 502;
  return new CloudRefusal(status, sentence);
}

export function requireCloud(dataDir: string): CloudConfig {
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

/** The words the service says for a wrong pair; said here too when it says nothing readable. */
export const WRONG_PAIR = "That name and password do not match.";

/**
 * Sign in by name (or e-mail) and password: the service's /api/signin/password, which answers the same
 * session a browser gets (its cookie, 30 days). The session is kept in cloud.json (0600) and is what the
 * commands use from now on; an owner key kept there before stays (for `tinking allow`). The password is sent
 * once and never written, printed or put in a message.
 */
export async function loginWithPassword(dataDir: string, opts: { name: string; password: string; api?: string }): Promise<string> {
  const api = normalizeApi(opts.api ?? DEFAULT_API);
  const name = String(opts.name ?? "").trim();
  const password = String(opts.password ?? "");
  if (!name || !password) throw new CloudRefusal(400, WRONG_PAIR);
  const a = await call(`${api}/api/signin/password`, "POST", {
    body: JSON.stringify({ name, password }),
    headers: { "content-type": "application/json", origin: api },
  });
  if (a.status === 401 || a.status === 400) throw new CloudRefusal(401, WRONG_PAIR);
  if (a.status !== 200) throw failure(a, password);
  const handle = jsonOf(a)?.handle;
  if (handle === null) throw new CloudRefusal(409, `Pick your name first: ${api}/signin/name, then sign in again.`);
  const cookies = typeof a.headers.getSetCookie === "function" ? a.headers.getSetCookie() : [a.headers.get("set-cookie") ?? ""];
  const session = cookies.map((c) => /^__Host-tinking=([0-9a-f]{64});/.exec(c)?.[1]).find(Boolean);
  if (typeof handle !== "string" || !HANDLE_RE.test(handle) || !session) throw new CloudRefusal(502, "The service did not say who signed in.");
  // An owner key kept for this service stays, with its own handle.
  const before = readCloud(dataDir);
  const kept = before && before.key && before.api === api ? { key: before.key, keyHandle: before.keyHandle ?? (before.session ? undefined : before.handle) } : { key: "" };
  writeCloud(dataDir, { api, handle, session, ...kept });
  return handle;
}

// ---------------------------------------------------------------------------------------------
// Publish

export const mbText = (n: number) => `${String(Math.round(n / 100_000) / 10).replace(/\.0$/, "")} MB`;

export function loadField(store: FieldStore, field: string): FieldDocument {
  if (typeof field !== "string" || !FIELD_ID_RE.test(field) || !store.fieldExists(field)) {
    throw new CloudRefusal(404, `There is no Field called ${JSON.stringify(String(field ?? "")).slice(0, 90)}.`);
  }
  return store.loadReadOnly(field);
}

/** A copy of the document without references to files that are not on this computer. */
export function withoutMissingFiles(store: FieldStore, doc: FieldDocument): FieldDocument {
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
  const { field, files, report } = checkedParts(store, withoutMissingFiles(store, doc));
  const entry = readPublished(dataDir)[fieldId];
  const slug = entry && entry.handle === cfg.handle && SLUG_RE.test(entry.slug) ? entry.slug : field.name;
  if (!SLUG_RE.test(slug)) throw new CloudRefusal(400, "This Field's name cannot be made into a link.");
  return { cfg, slug, url: `${cfg.api}/@${cfg.handle}/${slug}`, field, files, report, revision: doc.revision ?? 0 };
}

/**
 * The published form of a document (without its missing files) and the files it points at, with their real sizes and
 * types, refused in plain words past what the service takes. Publishing and `tinking post` both send through it.
 */
export function checkedParts(store: FieldStore, doc: FieldDocument): { field: PublishedField; files: PublishedFileRef[]; report: PublishReport } {
  let out: ReturnType<typeof toPublished>;
  try {
    out = toPublished(doc);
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
  return { field, files, report };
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

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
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
  const who = auth(cfg);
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
      ...who,
      body: b.buf,
      headers: { "content-type": b.ref.mimeType, "x-sha256": b.sha },
      timeoutMs: cloudNet.uploadTimeoutMs,
    });
    if (a.status !== 204 && a.status !== 200) throw refused(a, cfg);
  };

  if (bytes.size) {
    const files = [...bytes.values()].map((b) => ({ assetId: b.ref.assetId, sha256: b.sha, sizeBytes: b.buf.byteLength, mimeType: b.ref.mimeType }));
    const a = await call(`${base}/files/check`, "POST", { ...who, ...json({ files }) });
    if (a.status !== 200) throw refused(a, cfg);
    const need = jsonOf(a)?.need;
    if (!Array.isArray(need)) throw new CloudRefusal(502, "The service did not say which files it needs.");
    for (const id of need) if (typeof id === "string") await upload(id);
  }

  const png = opts.picturePng;
  if (png && png.byteLength <= PUBLISH_LIMITS.pictureBytes && isPng(png)) {
    const a = await call(`${base}/picture`, "PUT", { ...who, body: png, headers: { "content-type": "image/png" }, timeoutMs: cloudNet.uploadTimeoutMs });
    if (a.status !== 204 && a.status !== 200) throw refused(a, cfg);
  }

  const sendDoc = () => call(base, "PUT", { ...who, ...json({ field: p.field, listed: opts.listed === true }), timeoutMs: cloudNet.uploadTimeoutMs });
  let a = await sendDoc();
  if (a.status === 409) {
    const missing = jsonOf(a)?.missing;
    if (!Array.isArray(missing)) throw refused(a, cfg);
    for (const id of missing) if (typeof id === "string") await upload(id);
    a = await sendDoc();
  }
  if (a.status !== 200) throw refused(a, cfg);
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
  const a = await call(`${cfg.api}/api/f/${entry.handle}/${entry.slug}`, "DELETE", auth(cfg));
  if (a.status !== 204 && a.status !== 200 && a.status !== 404) throw refused(a, cfg);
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
  const tooBig = "That thought is larger than a published thought can be.";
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
  const renamed = new Map<string, string>();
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
    total += bytes.byteLength;
    const own = idOfBytes(id, sha256(bytes));
    try {
      store.storeAssetExact(own, mimeOf.get(id) ?? "application/octet-stream", Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      if (own !== id) renamed.set(id, own);
    } catch {
      // left missing
    }
  }

  return store.importPublished(renameFiles(p, renamed), slug).id;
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

// ---------------------------------------------------------------------------------------------
// Plans: see them, see yours, pay or manage on Stripe's own page (`tinking plan`)

const PLAN_NAMES = ["monthly", "yearly"] as const;
const DISPLAY_PLAN_NAMES = ["monthly", "yearly", "lifetime"] as const;
type PlanName = (typeof PLAN_NAMES)[number];
type DisplayPlanName = (typeof DISPLAY_PLAN_NAMES)[number];
const isPlanName = (x: unknown): x is PlanName => typeof x === "string" && (PLAN_NAMES as readonly string[]).includes(x);
const isDisplayPlanName = (x: unknown): x is DisplayPlanName => typeof x === "string" && (DISPLAY_PLAN_NAMES as readonly string[]).includes(x);

export const PLAN_USAGE = "Usage: tinking plan [monthly|yearly|manage] [--print]";
const NOT_STRIPE = "The service sent an address that is not Stripe's.";
const NO_PLAN_ANSWER = "The service did not say what plan this handle has.";
const MAX_AMOUNT = 100_000_000;
const MAX_ADDRESS = 2_000;
// The earliest and latest instants that count as a date (a whole number of ms, 2020 to 2100).
const FIRST_DATE = Date.UTC(2020, 0, 1);
const LAST_DATE = Date.UTC(2101, 0, 1) - 1;

interface PlanEntry {
  plan: DisplayPlanName;
  amount: number;
  currency: string;
  every: "month" | "year" | null;
}

/** The currency's own number of decimals, or null when Intl does not know the code. */
function currencyDigits(currency: unknown): number | null {
  if (typeof currency !== "string" || !/^[A-Za-z]{3}$/.test(currency)) return null;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return null;
  }
}

/** `$8`, `$8.50`, `¥1,200`: a whole amount is shown without `.00`. */
export function moneyText(amount: number, currency: string): string {
  const digits = currencyDigits(currency) ?? 2;
  const whole = amount % 10 ** digits === 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).format(amount / 10 ** digits);
}

/** The plans the service lists, keeping only well-formed entries, the first of a name twice. */
function planEntries(j: Record<string, unknown> | null): PlanEntry[] {
  const list = j && Array.isArray(j.plans) ? (j.plans as unknown[]) : [];
  const out: PlanEntry[] = [];
  for (const e of list) {
    if (!e || typeof e !== "object") continue;
    const { plan, amount, currency, every } = e as Record<string, unknown>;
    if (!isDisplayPlanName(plan) || out.some((p) => p.plan === plan)) continue;
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > MAX_AMOUNT) continue;
    if (currencyDigits(currency) === null) continue;
    if (every !== "month" && every !== "year" && every !== null) continue;
    out.push({ plan, amount, currency: currency as string, every });
  }
  return out;
}

const joinOr = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);

/** `11 January 2027`, the day in the given time zone, or null for anything that is not a date. */
export function dayText(ms: unknown, timeZone?: string): string | null {
  if (typeof ms !== "number" || !Number.isInteger(ms) || ms < FIRST_DATE || ms > LAST_DATE) return null;
  const parts = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long", year: "numeric", timeZone }).formatToParts(ms);
  const part = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${part("day")} ${part("month")} ${part("year")}`;
}

/** What follows the list for a signed-in person, from the billing answer. */
function billingLines(handle: string, j: Record<string, unknown> | null, plans: PlanEntry[], timeZone?: string): string[] {
  if (!j || typeof j.member !== "boolean") throw new CloudRefusal(502, NO_PLAN_ANSWER);
  const who = `@${handle}`;
  if (!j.member) {
    const out = [`${who} has no plan.`];
    if (plans.length) out.push(`To pay: ${joinOr(plans.map((p) => `tinking plan ${p.plan}`))}`);
    return out;
  }
  if (j.plan === "lifetime") return [`${who} has Tinking Plus for life.`];
  let first = `${who} has a plan.`;
  if (j.plan === "monthly" || j.plan === "yearly") {
    const renews = dayText(j.renewsAt, timeZone);
    const ends = dayText(j.endsAt, timeZone);
    first = `${who} has the ${j.plan} plan.`;
    if (renews) first += ` It renews on ${renews}.`;
    else if (ends) first += ` It ends on ${ends} and will not renew.`;
  }
  const out = [first];
  if (j.pastDue === true) out.push("The last payment did not go through. Stripe is trying the card again.");
  out.push("Card, invoices, cancel: tinking plan manage");
  return out;
}

/**
 * The address a door sent, if it is Stripe's own page: https, no user, no port, the host exactly.
 * These two hosts are Stripe's own and change only if the owner gives Stripe a custom domain.
 * What is shown and opened is the parsed address's own text, never the string as sent.
 */
const STRIPE_HOSTS = { checkout: "checkout.stripe.com", portal: "billing.stripe.com" } as const;

function stripeAddress(raw: unknown, door: keyof typeof STRIPE_HOSTS): string {
  if (typeof raw !== "string" || raw.length > MAX_ADDRESS) throw new CloudRefusal(502, NOT_STRIPE);
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new CloudRefusal(502, NOT_STRIPE);
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.host !== STRIPE_HOSTS[door]) {
    throw new CloudRefusal(502, NOT_STRIPE);
  }
  // The limit holds for what is shown too: the parsed text can be longer than what was sent.
  if (u.href.length > MAX_ADDRESS) throw new CloudRefusal(502, NOT_STRIPE);
  return u.href;
}

type Starter = (command: string, args: string[], options: { detached: boolean; stdio: "ignore" }) => { on?: (ev: "error", fn: () => void) => unknown; unref?: () => void };

/**
 * Opens an https address in the person's browser without waiting. The address is one argument,
 * never part of a shell command. An opener that is missing or fails is silent: the address has
 * been printed above it either way. `deps` lets tests name the platform and the starter.
 */
export function openInBrowser(
  url: string,
  deps: { platform?: NodeJS.Platform; spawn?: Starter; env?: Record<string, string | undefined> } = {},
): boolean {
  let href: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    href = u.href;
  } catch {
    return false;
  }
  const platform = deps.platform ?? process.platform;
  const start = deps.spawn ?? (nodeSpawn as unknown as Starter);
  // On Windows, Windows' own rundll32 by its full path, never one found first on the search path.
  const env = deps.env ?? process.env;
  const rundll32 = `${env.SystemRoot || env.windir || "C:\\Windows"}\\System32\\rundll32.exe`;
  const [command, args] =
    platform === "darwin" ? ["open", [href]] : platform === "win32" ? [rundll32, ["url.dll,FileProtocolHandler", href]] : ["xdg-open", [href]];
  try {
    const child = start(command as string, args as string[], { detached: true, stdio: "ignore" });
    child?.on?.("error", () => {});
    child?.unref?.();
    return true;
  } catch {
    return false;
  }
}

export interface PlanOpts {
  print?: boolean;
  /** Read only when not signed in, for the price list. */
  api?: string;
  open?: (url: string) => unknown;
  /** The zone dates are shown in; the machine's by default. */
  timeZone?: string;
  /** The service used when not signed in and no `api` is given. Tests pass their fake. */
  defaultApi?: string;
}

/** `tinking plan [monthly|yearly|manage]`: returns the lines to print. */
export async function planCommand(dataDir: string, words: string[], opts: PlanOpts = {}): Promise<string[]> {
  if (words.length > 1) throw new CloudRefusal(400, PLAN_USAGE);
  const word = words[0];
  if (word === undefined) return planList(dataDir, opts);
  if (word === "manage") return planOpen(dataDir, "portal", opts);
  if (isPlanName(word)) return planOpen(dataDir, "checkout", opts, word);
  throw new CloudRefusal(400, PLAN_USAGE);
}

async function planList(dataDir: string, opts: PlanOpts): Promise<string[]> {
  const cfg = readCloud(dataDir);
  const api = cfg ? cfg.api : normalizeApi(opts.api ?? opts.defaultApi ?? DEFAULT_API);
  // The price list is public: it never carries the key. The two reads go at the same time.
  const [plansAnswer, billingAnswer] = await Promise.all([
    call(`${api}/api/plans`, "GET"),
    cfg ? call(`${api}/api/billing`, "GET", auth(cfg)) : null,
  ]);
  if (plansAnswer.status !== 200) throw failure(plansAnswer, secretOf(cfg));
  if (cfg && billingAnswer && billingAnswer.status !== 200) throw refused(billingAnswer, cfg);

  const plans = planEntries(jsonOf(plansAnswer));
  const width = Math.max(0, ...plans.map((p) => p.plan.length)) + 2;
  const every = (e: PlanEntry["every"]) => (e === "month" ? " a month" : e === "year" ? " a year" : " once");
  const lines = ["Tinking Plus"];
  if (plans.length) for (const p of plans) lines.push(`  ${p.plan.padEnd(width)}${moneyText(p.amount, p.currency)}${every(p.every)}`);
  else lines.push("  No plan is for sale yet.");

  if (cfg) return [...lines, "", ...billingLines(cfg.handle, jsonOf(billingAnswer!), plans, opts.timeZone)];
  // Nothing to pay for: no sign-in line.
  if (!plans.length) return lines;
  return [...lines, "", `To pay, ${SIGN_IN_FIRST[0]!.toLowerCase()}${SIGN_IN_FIRST.slice(1)}`];
}

async function planOpen(dataDir: string, door: keyof typeof STRIPE_HOSTS, opts: PlanOpts, plan?: PlanName): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  const a =
    door === "checkout"
      ? await call(`${cfg.api}/api/billing/checkout`, "POST", { ...auth(cfg), body: JSON.stringify({ plan }), headers: { "content-type": "application/json" } })
      : await call(`${cfg.api}/api/billing/portal`, "POST", auth(cfg));
  if (a.status !== 200) throw refused(a, cfg);
  const href = stripeAddress(jsonOf(a)?.url, door);
  if (opts.print) return [href];
  (opts.open ?? openInBrowser)(href);
  return door === "checkout"
    ? [`Opening Stripe's payment page for the ${plan} plan:`, href, "", "When you have paid, `tinking plan` shows it."]
    : ["Opening Stripe's billing page:", href];
}

// ---------------------------------------------------------------------------------------------
// Who may sign in while sign-up is closed (the owner's list)

export const ALLOW_USAGE = "Usage: tinking allow <address> | tinking allow --remove <address> | tinking allow --list";

/** `tinking allow`: adds an address to the list, takes one off, or lists them. Returns the lines to print. */
export async function allowCommand(dataDir: string, o: { address?: string; remove?: boolean; list?: boolean }): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  // The list is the owner's: only the owner key changes it, never a sign-in by name and password.
  if (!cfg.key) throw new CloudRefusal(401, NEEDS_OWNER_KEY);
  if (o.list) {
    if (o.address !== undefined || o.remove) throw new CloudRefusal(400, ALLOW_USAGE);
    const a = await call(`${cfg.api}/api/allow`, "GET", { key: cfg.key });
    if (a.status !== 200) throw failure(a, cfg.key);
    const rows = jsonOf(a)?.allowed;
    const list = Array.isArray(rows) ? rows.filter((r): r is { email: string } => !!r && typeof (r as { email?: unknown }).email === "string") : [];
    if (!list.length) return ["Nobody is on the list yet."];
    return [`${list.length === 1 ? "1 address" : `${list.length} addresses`} may sign in:`, ...list.map((r) => `  ${plainSentence(r.email)}`)];
  }
  const address = (o.address ?? "").trim();
  if (!address) throw new CloudRefusal(400, ALLOW_USAGE);
  const a = await call(`${cfg.api}/api/allow`, o.remove ? "DELETE" : "POST", {
    key: cfg.key,
    body: JSON.stringify({ email: address }),
    headers: { "content-type": "application/json" },
  });
  if (a.status !== 200) throw failure(a, cfg.key);
  const j = jsonOf(a);
  const said = typeof j?.email === "string" ? plainSentence(j.email) : address;
  if (!o.remove) return [`${said} may sign in now.`];
  if (j?.was === false) return [`${said} was not on the list.`];
  return [`${said} can no longer sign in. If it has an account, it is signed out everywhere; the account and its Fields are kept.`];
}

// ---------------------------------------------------------------------------------------------
// The Collective: the owner takes a thought off it (it stays public at its address)

export const HIDE_USAGE = "Usage: tinking hide <address> | tinking hide --show <address>";

/** `tinking hide <address>`: takes a public thought off the Collective (`--show` puts it back). Owner key of `tink` only. */
export async function hideCommand(dataDir: string, o: { address?: string; show?: boolean }): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  const address = (o.address ?? "").trim();
  if (!/\/@[a-z0-9][a-z0-9-]{1,30}\/[a-z0-9][a-z0-9-]{0,79}\/?(?:[?#].*)?$/.test(address)) throw new CloudRefusal(400, HIDE_USAGE);
  // A view or edit link's secret is never sent: only the Field's plain address.
  const plain = address.replace(/[?#].*$/, "");
  const a = await call(`${cfg.api}/api/popular/hide`, "POST", {
    key: cfg.key,
    body: JSON.stringify({ address: plain, hidden: !o.show }),
    headers: { "content-type": "application/json" },
  });
  if (a.status !== 200) throw failure(a, cfg.key);
  const j = jsonOf(a);
  const at = typeof j?.handle === "string" && typeof j?.field === "string" ? `@${plainSentence(j.handle)}/${plainSentence(j.field)}` : plain;
  return [o.show ? `${at} may show in the Collective again.` : `${at} is off the Collective. It stays public at its address.`];
}

/**
 * One JSON door of the service as the signed-in account (the runner's token doors): the session when
 * there is one (its cookie and Origin), else the owner key. Returns the answer's JSON; a refusal says
 * the service's own sentence, never the key or the session.
 */
export async function cloudJson(dataDir: string, pathName: string, method: string, body?: unknown): Promise<{ cfg: CloudConfig; json: Record<string, unknown> }> {
  const cfg = requireCloud(dataDir);
  const a = await call(`${cfg.api}${pathName}`, method, {
    ...auth(cfg),
    ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
  });
  if (a.status < 200 || a.status >= 300) throw refused(a, cfg);
  return { cfg, json: jsonOf(a) ?? {} };
}
