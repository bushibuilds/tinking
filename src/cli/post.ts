// `tinking post` (contract section 59): an editable thought on the account's Desk, the same kind of thing the app makes,
// from a Field on this computer (its Tinks, boxes, wires and files) or from a fixed page of the account's
// (`tinking publish` makes those: shown as sent, not editable in the app).
//
// - The thought's doors take a session, not the key: with an owner key a session is made here for this run alone (six
//   hours at most) and ended when the run ends, on success, failure or Ctrl-C. A session from `tinking login` (name and
//   password) is the person's own and is used as it is.
// - Every file is sent with its SHA-256 (the service refuses other bytes), and at the end the service is asked which
//   files it holds with those very bytes: none may be missing.
// - Resumable: what was made is written in posted.json in the data folder before its files go, so the same command
//   again sends only the files the thought does not hold yet. Once finished, the same command says where it is; `--new`
//   makes another.
import * as fs from "node:fs";
import * as path from "node:path";
import type { FieldStore } from "../engine/index.js";
import {
  CloudRefusal,
  call,
  checkedParts,
  cloudNet,
  failure,
  jsonOf,
  loadField,
  mbText,
  parseLink,
  readPublished,
  requireCloud,
  sha256,
  withoutMissingFiles,
  writeAtomic,
  type Answer,
  type CloudConfig,
} from "./cloud.js";

export type Visibility = "private" | "link" | "public";
export const VISIBILITIES: readonly Visibility[] = ["private", "link", "public"];
export const POST_USAGE = "Usage: tinking post <field> [--visibility private|link|public] [--new] | tinking post <address of your fixed page> [--remove-page] [--visibility private|link|public]";

/** How long a session made here for one run may last, at most (the run ends it before). */
export const RUN_SESSION_MINUTES = 360;
/** As the service's keep door: the Field file sent to be kept, at most. */
const KEEP_BYTES = 6_000_000;
/** Files sent at once. */
const AT_ONCE = 3;

export interface PostOpts {
  visibility?: Visibility;
  /** Make another thought even when this one was posted before. */
  again?: boolean;
  /** A fixed page: take it down once the thought holds everything. */
  removePage?: boolean;
  /** Where progress goes (a line at a time). */
  progress?: (line: string) => void;
}

interface PostedEntry {
  api: string;
  handle: string;
  /** The thought's id on the account. */
  field: string;
  url: string;
  /** The local Field's revision it was made from (a Field here), so a changed Field is not finished into an old one. */
  revision?: number;
  done: boolean;
  at: string;
}

// ---------------------------------------------------------------------------------------------
// posted.json

const postedPath = (dataDir: string) => path.join(path.resolve(dataDir), "posted.json");

function readPosted(dataDir: string): Record<string, PostedEntry> {
  try {
    const j = JSON.parse(fs.readFileSync(postedPath(dataDir), "utf8")) as unknown;
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, PostedEntry>) : {};
  } catch {
    return {};
  }
}

function writePosted(dataDir: string, key: string, entry: PostedEntry | null): void {
  const all = readPosted(dataDir);
  if (entry) all[key] = entry;
  else delete all[key];
  writeAtomic(postedPath(dataDir), `${JSON.stringify(all, null, 2)}\n`, 0o600);
}

const entryFor = (dataDir: string, key: string, cfg: CloudConfig): PostedEntry | null => {
  const e = readPosted(dataDir)[key];
  return e && e.api === cfg.api && e.handle === cfg.handle && typeof e.field === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(e.field) ? e : null;
};

// ---------------------------------------------------------------------------------------------
// A session for this run

interface Run {
  cfg: CloudConfig;
  session: string;
  /** Made here: ended when the run ends. */
  mine: boolean;
}

const SESSION_COOKIE = /^__Host-tinking=([0-9a-f]{64});/;

async function openRun(cfg: CloudConfig): Promise<Run> {
  if (cfg.session) return { cfg, session: cfg.session, mine: false };
  const a = await call(`${cfg.api}/api/key`, "POST", {
    body: JSON.stringify({ key: cfg.key, minutes: RUN_SESSION_MINUTES }),
    headers: { "content-type": "application/json", origin: cfg.api },
  });
  if (a.status === 401 || a.status === 403) throw new CloudRefusal(401, "That key was not accepted.");
  if (a.status !== 200) throw failure(a, cfg.key);
  const cookies = typeof a.headers.getSetCookie === "function" ? a.headers.getSetCookie() : [a.headers.get("set-cookie") ?? ""];
  const session = cookies.map((c) => SESSION_COOKIE.exec(c)?.[1]).find(Boolean);
  if (!session) throw new CloudRefusal(502, "The service did not give a session.");
  return { cfg, session, mine: true };
}

/** Ends a session made for this run (never the person's own). Quietly: the run's answer is what counts. */
export async function endRun(run: Run): Promise<void> {
  if (!run.mine || !run.session) return;
  const session = run.session;
  run.session = "";
  try {
    await call(`${run.cfg.api}/api/signout`, "POST", { session, timeoutMs: 10_000 });
  } catch {
    // The session ends by itself within RUN_SESSION_MINUTES.
  }
}

/** Runs fn with a session; a session made for it is ended after, also on failure and on Ctrl-C. */
async function withRun<T>(cfg: CloudConfig, fn: (run: Run) => Promise<T>): Promise<T> {
  const run = await openRun(cfg);
  const onSignal = (sig: NodeJS.Signals) => {
    void endRun(run).finally(() => process.exit(sig === "SIGINT" ? 130 : 143));
  };
  if (run.mine) {
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
  }
  try {
    return await fn(run);
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    await endRun(run);
  }
}

/** One request of the run: its session (cookie and Origin), JSON in and out. */
async function ask(run: Run, method: string, pathName: string, body?: unknown, timeoutMs?: number): Promise<Answer> {
  return call(`${run.cfg.api}${pathName}`, method, {
    session: run.session,
    ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    ...(timeoutMs ? { timeoutMs } : {}),
  });
}

function refusal(a: Answer, run: Run): CloudRefusal {
  if (a.status === 401) return new CloudRefusal(401, run.mine ? "The service did not take this run's sign-in." : "Your sign-in has ended: tinking login.");
  return failure(a, run.cfg.key || run.cfg.session);
}

const enc = encodeURIComponent;
const thoughtPath = (h: string, f: string) => `/api/live/${enc(h)}/${enc(f)}`;

// ---------------------------------------------------------------------------------------------
// Files

interface LocalFile {
  assetId: string;
  sha256: string;
  sizeBytes: number;
  mimeType: string;
}

/** Which of these files the thought does not hold with these bytes; null when the thought is not there. */
async function needOf(run: Run, h: string, f: string, files: LocalFile[]): Promise<string[] | null> {
  const a = await ask(run, "POST", `${thoughtPath(h, f)}/files/check`, { files: files.map((x) => ({ assetId: x.assetId, sha256: x.sha256 })) });
  if (a.status === 404) return null;
  if (a.status !== 200) throw refusal(a, run);
  const need = jsonOf(a)?.need;
  if (!Array.isArray(need)) throw new CloudRefusal(502, "The service did not say which files it needs.");
  return need.filter((x): x is string => typeof x === "string");
}

async function sendFiles(run: Run, h: string, f: string, store: FieldStore, files: LocalFile[], progress: (line: string) => void): Promise<void> {
  const total = files.reduce((n, x) => n + x.sizeBytes, 0);
  let sent = 0, bytes = 0;
  const queue = [...files];
  const one = async (x: LocalFile) => {
    for (let attempt = 1; ; attempt++) {
      let a: Answer | null = null;
      try {
        const buf = new Uint8Array(store.getAsset(x.assetId).buffer);
        if (sha256(buf) !== x.sha256) throw new CloudRefusal(409, `The file ${x.assetId} changed on this computer while it was being sent. Run the same command again.`);
        a = await call(`${run.cfg.api}${thoughtPath(h, f)}/files/${enc(x.assetId)}`, "PUT", {
          session: run.session,
          body: buf,
          headers: { "content-type": x.mimeType || "application/octet-stream", "x-sha256": x.sha256 },
          timeoutMs: cloudNet.uploadTimeoutMs,
        });
      } catch (e) {
        if (!(e instanceof CloudRefusal) || (e.status !== 502 && e.status !== 504) || attempt >= 3) throw e;
      }
      if (a && (a.status === 204 || a.status === 200)) break;
      if (a && (a.status < 500 || attempt >= 3)) throw refusal(a, run);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
    sent++;
    bytes += x.sizeBytes;
    if (sent === files.length || sent % 10 === 0) progress(`Sent ${sent} of ${files.length} files (${mbText(bytes)} of ${mbText(total)}).`);
  };
  const worker = async () => {
    for (let x = queue.shift(); x; x = queue.shift()) await one(x);
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, files.length) }, worker));
}

// ---------------------------------------------------------------------------------------------
// Who can see it

async function setVisibility(run: Run, h: string, f: string, v: Visibility): Promise<string> {
  const a = await ask(run, "POST", `${thoughtPath(h, f)}/visibility`, { visibility: v === "link" ? "invite" : v });
  if (a.status !== 200) throw refusal(a, run);
  if (v !== "link") return v === "public" ? "Public: anyone can open it." : "Private: only you can open it.";
  const l = await ask(run, "POST", `${thoughtPath(h, f)}/links`, { role: "view" });
  if (l.status !== 200) throw refusal(l, run);
  const url = jsonOf(l)?.url;
  if (typeof url !== "string" || !url.startsWith(`${run.cfg.api}/@${h}/${f}?k=`)) throw new CloudRefusal(502, "The service did not give a link.");
  return `Link only: whoever has this link can open it: ${url}`;
}

const madeLine = (h: string, url: string) => `An editable thought on @${h}'s Desk: ${url}`;

// ---------------------------------------------------------------------------------------------
// From a Field here

export async function postField(store: FieldStore, dataDir: string, fieldId: string, opts: PostOpts = {}): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  const doc = loadField(store, fieldId);
  const clean = withoutMissingFiles(store, doc);
  const { files: refs } = checkedParts(store, clean);
  const files: LocalFile[] = refs.map((r) => {
    const buf = new Uint8Array(store.getAsset(r.assetId).buffer);
    return { assetId: r.assetId, sha256: sha256(buf), sizeBytes: buf.byteLength, mimeType: r.mimeType };
  });
  const title = (doc.title || fieldId).trim().slice(0, 120) || fieldId;
  const body = JSON.stringify({ title, field: clean });
  if (Buffer.byteLength(body) > KEEP_BYTES) {
    throw new CloudRefusal(413, `This Field's Tinks come to ${mbText(Buffer.byteLength(body))} (its files apart). An editable thought can be sent from at most ${mbText(KEEP_BYTES)}.`);
  }
  const progress = opts.progress ?? (() => {});
  const h = cfg.handle;
  const revision = doc.revision ?? 0;

  return withRun(cfg, async (run) => {
    let entry = entryFor(dataDir, fieldId, cfg);
    let need = entry ? await needOf(run, h, entry.field, files) : null;
    if (entry && need === null) entry = null; // deleted on the account since
    const lines: string[] = [];
    if (entry && entry.done && !opts.again) {
      lines.push(`Already ${madeLine(h, entry.url).replace(/^An/, "an")}`);
      if (opts.visibility) lines.push(await setVisibility(run, h, entry.field, opts.visibility));
      lines.push(`To make another from this Field: tinking post ${fieldId} --new`);
      return lines;
    }
    if (entry && !entry.done && entry.revision !== revision) {
      // Begun from an earlier state of this Field: that unfinished thought goes, and a new one is made of it as it is now.
      const d = await ask(run, "DELETE", thoughtPath(h, entry.field));
      if (d.status !== 204 && d.status !== 404) throw refusal(d, run);
      entry = null;
    }
    if (!entry || entry.done) {
      const a = await ask(run, "POST", `/api/live/${enc(h)}`, JSON.parse(body), cloudNet.uploadTimeoutMs);
      if (a.status !== 200) throw refusal(a, run);
      const j = jsonOf(a);
      const field = j?.field;
      if (typeof field !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(field)) throw new CloudRefusal(502, "The service did not say where the thought is.");
      entry = { api: cfg.api, handle: h, field, url: `${cfg.api}/@${h}/${field}`, revision, done: false, at: new Date().toISOString() };
      writePosted(dataDir, fieldId, entry);
      need = files.map((x) => x.assetId);
    }
    const made = entry;
    try {
      const todo = files.filter((x) => need!.includes(x.assetId));
      if (todo.length) await sendFiles(run, h, made.field, store, todo, progress);
      const left = await needOf(run, h, made.field, files);
      if (left === null) throw new CloudRefusal(404, "The thought was deleted while its files were being sent.");
      if (left.length) throw new CloudRefusal(502, `The service does not hold ${left.length === 1 ? "1 file" : `${left.length} files`} with the bytes sent.`);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      throw new CloudRefusal(e instanceof CloudRefusal ? e.status : 500, `${why} Not finished: ${made.url} is there without all its files. Run the same command again to send the rest.`);
    }
    writePosted(dataDir, fieldId, { ...made, done: true });
    lines.push(madeLine(h, made.url));
    lines.push(await setVisibility(run, h, made.field, opts.visibility ?? "private"));
    const page = readPublished(dataDir)[fieldId];
    if (page) lines.push(`Its fixed page stays at ${page.url} (tinking unpublish ${fieldId} takes it down).`);
    return lines;
  });
}

// ---------------------------------------------------------------------------------------------
// From a fixed page of the account's

export async function postPage(dataDir: string, link: string, opts: PostOpts = {}): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  const { origin, handle: h, slug } = parseLink(link);
  if (origin !== cfg.api) throw new CloudRefusal(400, `That page is on ${new URL(origin).host}; you are signed in to ${new URL(cfg.api).host}.`);
  if (h !== cfg.handle) throw new CloudRefusal(403, `That page is @${h}'s. Only its owner can make it an editable thought; sign in as @${h}.`);
  const key = `page:@${h}/${slug}`;
  const page = `${cfg.api}/@${h}/${slug}`;
  const progress = opts.progress ?? (() => {});

  return withRun(cfg, async (run) => {
    let entry = entryFor(dataDir, key, cfg);
    if (entry && (await needOf(run, h, entry.field, [])) === null) entry = null;
    const lines: string[] = [];
    if (entry && entry.done && !opts.again) {
      lines.push(`Already ${madeLine(h, entry.url).replace(/^An/, "an")}`);
      if (opts.visibility) lines.push(await setVisibility(run, h, entry.field, opts.visibility));
    } else {
      let to = entry && !entry.done ? entry.field : "";
      for (let rounds = 0; ; rounds++) {
        if (rounds > 100) throw new CloudRefusal(502, "The service kept saying files are left.");
        const a = await ask(run, "POST", `/api/f/${enc(h)}/${enc(slug)}/thought`, to ? { to } : {}, cloudNet.uploadTimeoutMs);
        if (a.status === 404 && !to) throw new CloudRefusal(404, `There is no fixed page at ${page}.`);
        if (a.status !== 200) {
          const e = refusal(a, run);
          throw to ? new CloudRefusal(e.status, `${e.message} Not finished: ${cfg.api}/@${h}/${to} is there without all its files. Run the same command again to copy the rest.`) : e;
        }
        const j = jsonOf(a);
        const field = j?.field, left = j?.left, all = j?.files;
        if (typeof field !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(field) || typeof left !== "number") throw new CloudRefusal(502, "The service did not say where the thought is.");
        if (!to) {
          to = field;
          entry = { api: cfg.api, handle: h, field, url: `${cfg.api}/@${h}/${field}`, done: false, at: new Date().toISOString() };
          writePosted(dataDir, key, entry);
        }
        if (typeof all === "number" && all > 0) progress(`Copied ${all - left} of ${all} files.`);
        if (left <= 0) break;
      }
      entry = { ...entry!, done: true };
      writePosted(dataDir, key, entry);
      lines.push(madeLine(h, entry.url));
      lines.push(await setVisibility(run, h, entry.field, opts.visibility ?? "private"));
      lines.push("Not carried over from the fixed page: its upvotes, its comments and its address.");
    }
    if (opts.removePage) {
      const d = await ask(run, "DELETE", `/api/f/${enc(h)}/${enc(slug)}`);
      if (d.status !== 204 && d.status !== 200 && d.status !== 404) throw refusal(d, run);
      lines.push(`The fixed page is taken down: ${page} shows nothing now.`);
    } else {
      lines.push(`The fixed page stays at ${page} (--remove-page takes it down).`);
    }
    return lines;
  });
}

/** `tinking post <field | address>`: which of the two. */
export async function postCommand(store: FieldStore, dataDir: string, what: string, opts: PostOpts): Promise<string[]> {
  if (opts.visibility !== undefined && !VISIBILITIES.includes(opts.visibility)) throw new CloudRefusal(400, POST_USAGE);
  if (/^https?:\/\//i.test(what)) return postPage(dataDir, what, opts);
  if (opts.removePage) throw new CloudRefusal(400, "--remove-page is for a fixed page's address.");
  if (/\.json$/i.test(what) && fs.existsSync(what)) throw new CloudRefusal(400, `${what} is a file. Make it a Field here first (tinking open ${what}), then post the Field it names.`);
  return postField(store, dataDir, what, opts);
}
